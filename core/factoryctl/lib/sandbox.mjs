import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { FactoryError, slugify, matchAny } from './util.mjs';
import { addEvent } from './run.mjs';
import { ignoreRuntime } from './layout.mjs';

const LOCKFILES = [
  'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'package.json',
  'requirements.txt', 'poetry.lock', 'uv.lock', 'pyproject.toml',
  'go.sum', 'go.mod', 'Cargo.lock', 'Cargo.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'Gemfile.lock',
];

export const dockerAvailable = () => spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 15000 }).status === 0;

export function executionMode(cfg) {
  if (cfg.execution.mode === 'host') return 'host';
  if (dockerAvailable()) return 'docker';
  if (cfg.execution.mode === 'auto') return 'host';
  return 'unavailable';
}

const repoName = (root) => `${slugify(path.basename(root), 30)}-${crypto.createHash('sha256').update(root).digest('hex').slice(0, 6)}`;

function hashFiles(files) {
  const h = crypto.createHash('sha256');
  for (const f of files) if (fs.existsSync(f)) h.update(path.basename(f)).update(fs.readFileSync(f));
  return h.digest('hex').slice(0, 12);
}

const dockerfile = (root) => path.join(root, '.factory', 'sandbox', 'Dockerfile');
const composeFile = (root) => path.join(root, '.factory', 'sandbox', 'compose.yaml');

const depsHash = (workdir) => hashFiles(LOCKFILES.map((f) => path.join(workdir, f)));

export const imageTag = (root, workdir) =>
  `factory/${repoName(root)}:${hashFiles([dockerfile(root), ...LOCKFILES.map((f) => path.join(workdir, f))])}`;

/** Runs a command with its output streamed to a log file and, optionally, to stdout. */
function logged(cmd, args, { log, cwd, timeoutMs, echo = true, env }) {
  if (log) fs.mkdirSync(path.dirname(log), { recursive: true });
  const fd = log ? fs.openSync(log, 'a') : null;
  if (fd) fs.writeSync(fd, `\n$ ${[cmd, ...args].join(' ')}\n`);
  const res = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  const output = `${res.stdout || ''}${res.stderr || ''}`;
  if (fd) {
    fs.writeSync(fd, output);
    fs.closeSync(fd);
  }
  if (echo && output) process.stdout.write(output.length > 20000 ? `…(truncated, full log: ${log})\n${output.slice(-20000)}` : output);
  const timedOut = res.error?.code === 'ETIMEDOUT';
  return { code: timedOut ? 124 : res.status ?? 1, output, timedOut };
}

export function buildImage(root, workdir, { log } = {}) {
  if (!fs.existsSync(dockerfile(root))) throw new FactoryError(`missing ${dockerfile(root)}; run /factory:init`, 2);
  const tag = imageTag(root, workdir);
  if (spawnSync('docker', ['image', 'inspect', tag], { stdio: 'ignore' }).status === 0) return { tag, cached: true };
  const res = logged('docker', ['build', '-t', tag, '--label', `factory.repo=${repoName(root)}`, '-f', dockerfile(root), path.dirname(dockerfile(root))], { log, echo: false });
  if (res.code !== 0) throw new FactoryError(`sandbox image build failed:\n${res.output.slice(-4000)}`, 2);
  return { tag, cached: false };
}

function volumeArgs(root, cfg, workdir) {
  const hash = depsHash(workdir);
  return (cfg.sandbox.cache_paths || []).flatMap((p) => ['-v', `factory-${repoName(root)}-${slugify(p)}-${hash}:${p}`]);
}

function dockerArgs(root, cfg, workdir, { network, runId, name }) {
  const env = Object.entries(cfg.sandbox.env || {}).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
  return [
    'run', '--rm', '--name', name,
    '--label', `factory.repo=${repoName(root)}`, '--label', `factory.run=${runId || 'none'}`,
    ...(network ? [] : ['--network', 'none']),
    '-v', `${workdir}:/workspace`, '-w', '/workspace',
    ...volumeArgs(root, cfg, workdir), ...env,
  ];
}

/** Installs dependencies with network access into cache volumes, once per lockfile state. */
export function installDeps(root, cfg, workdir, { log, runId, force = false } = {}) {
  if (!cfg.sandbox.deps_command) return { skipped: true };
  const { tag } = buildImage(root, workdir, { log });
  const marker = path.join(root, '.factory', 'cache', `deps-${depsHash(workdir)}`);
  if (!force && fs.existsSync(marker)) return { cached: true };
  const name = `factory-deps-${process.pid}-${Date.now()}`;
  const res = logged('docker', [...dockerArgs(root, cfg, workdir, { network: true, runId, name }), tag, 'sh', '-c', cfg.sandbox.deps_command],
    { log, echo: false, timeoutMs: cfg.limits.run_timeout_min * 60000 });
  if (res.code !== 0) throw new FactoryError(`dependency install failed:\n${res.output.slice(-4000)}`, 2);
  ignoreRuntime(root, 'cache');
  fs.mkdirSync(path.dirname(marker), { recursive: true });
  fs.writeFileSync(marker, new Date().toISOString());
  return { cached: false };
}

/** Executes one shell command in the sandbox (or on the host in host mode). */
export function execute(root, cfg, command, { workdir, mode, runId, logName = 'exec', echo = true }) {
  const log = runId ? path.join(root, '.factory', 'runs', runId, 'logs', `${logName}.log`) : null;
  const timeoutMs = cfg.limits.run_timeout_min * 60000;
  const started = Date.now();
  if (runId) addEvent(root, runId, 'sandbox.start', { command, mode, log: logName });
  let res;
  if (mode === 'host') {
    res = logged('sh', ['-c', command], { log, cwd: workdir, timeoutMs, echo });
  } else {
    const { tag } = buildImage(root, workdir, { log });
    installDeps(root, cfg, workdir, { log, runId });
    const name = `factory-run-${process.pid}-${Date.now()}`;
    const online = cfg.execution.network_during_tests === true;
    if (fs.existsSync(composeFile(root))) {
      // Services (databases, queues) come from compose; its network should be `internal: true`.
      res = logged('docker', ['compose', '-f', composeFile(root), 'run', '--rm', '--name', name,
        '--label', `factory.run=${runId || 'none'}`, '-v', `${workdir}:/workspace`, ...volumeArgs(root, cfg, workdir), 'sandbox', 'sh', '-c', command],
        { log, timeoutMs, echo, env: { ...process.env, FACTORY_IMAGE: tag, FACTORY_WORKDIR: workdir } });
    } else {
      res = logged('docker', [...dockerArgs(root, cfg, workdir, { network: online, runId, name }), tag, 'sh', '-c', command], { log, timeoutMs, echo });
    }
    if (res.timedOut) spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
  }
  if (runId) addEvent(root, runId, 'sandbox.end', { command, mode, exit: res.code, ms: Date.now() - started, log: logName });
  return res;
}

export function containers(root) {
  const res = spawnSync('docker', ['ps', '--filter', `label=factory.repo=${repoName(root)}`, '--format', '{{json .}}'], { encoding: 'utf8', timeout: 10000 });
  if (res.status !== 0) return [];
  return res.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

export function clean(root, keep = 3) {
  const list = (args) => (spawnSync('docker', args, { encoding: 'utf8' }).stdout || '').split('\n').filter(Boolean);
  const label = `label=factory.repo=${repoName(root)}`;
  const running = list(['ps', '-aq', '--filter', label]);
  if (running.length) spawnSync('docker', ['rm', '-f', ...running]);
  const images = list(['images', `factory/${repoName(root)}`, '--format', '{{.Repository}}:{{.Tag}}']).slice(keep);
  if (images.length) spawnSync('docker', ['rmi', ...images]);
  return { containers: running.length, images: images.length };
}

export const isTestFile = (file, cfg) => matchAny(file, cfg.paths.tests);
