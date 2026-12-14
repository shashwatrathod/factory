import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { assetDir, writeJson } from './util.mjs';
import { loadConfig } from './config.mjs';
import { addEvent, decideGate, listRuns, loadRun, readGate, runDir, runsDir } from './run.mjs';
import { containers } from './sandbox.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const TEXT = /\.(md|json|jsonl|log|txt)$/;

function artifacts(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return artifacts(full, base);
    return TEXT.test(e.name) ? [path.relative(base, full)] : [];
  }).sort();
}

/** Resolves a file inside a run directory, refusing anything that escapes it. */
export function confined(dir, rel) {
  if (!rel || !TEXT.test(rel)) return null;
  const full = path.resolve(dir, rel);
  if (!full.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(full)) return null;
  const real = fs.realpathSync(full);
  return real.startsWith(fs.realpathSync(dir) + path.sep) ? real : null;
}

function tail(file, lines) {
  const text = fs.readFileSync(file, 'utf8');
  return lines ? text.split('\n').slice(-lines).join('\n') : text;
}

function events(root, id, limit = 300) {
  const file = path.join(runDir(root, id), 'events.jsonl');
  if (!fs.existsSync(file)) return [];
  return tail(file, limit + 1).split('\n').filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
}

const gates = (root, run) => run.stages.map((s) => readGate(root, run.id, s.id)).filter(Boolean);

function overview(root) {
  let cfg = null;
  let error = null;
  try { cfg = loadConfig(root); } catch (e) { error = e.message; }
  return {
    repo: path.basename(root),
    error,
    review_queue_max: cfg?.limits.review_queue_max ?? null,
    runs: listRuns(root).map((r) => ({ ...r, gates: gates(root, r) })),
  };
}

function detail(root, id) {
  const run = loadRun(root, id);
  const dir = runDir(root, id);
  const verdicts = fs.readdirSync(path.join(dir, 'gates'))
    .filter((f) => /^(fast|full|deep)-/.test(f))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, 'gates', f), 'utf8')))
    .sort((a, b) => a.ts.localeCompare(b.ts));
  return { ...run, gates: gates(root, run), verdicts, events: events(root, id), artifacts: artifacts(dir) };
}

/** After a decision on an unattended run, nothing is waiting, so start a headless session. */
function resume(root, run) {
  const cfg = loadConfig(root);
  const template = cfg.dashboard.resume_command;
  if (!run.unattended || !template?.length) return false;
  const [cmd, ...args] = template.map((a) => a.replaceAll('{id}', run.id));
  const out = fs.openSync(path.join(runDir(root, run.id), 'logs', 'resume.log'), 'a');
  const child = spawn(cmd, args, { cwd: root, detached: true, stdio: ['ignore', out, out] });
  child.on('error', (e) => addEvent(root, run.id, 'resume.failed', { error: e.message }));
  child.unref();
  addEvent(root, run.id, 'resume.spawned', { command: cmd });
  return true;
}

export function createServer(root, token = crypto.randomBytes(18).toString('base64url')) {
  const assets = assetDir('dashboard');
  const clients = new Set();

  const send = (res, code, body, type = 'application/json') => {
    res.writeHead(code, {
      'content-type': `${type}; charset=utf-8`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
    });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };

  const authorized = (req, url) => {
    const given = Buffer.from(String(req.headers['x-factory-token'] || url.searchParams.get('t') || ''));
    const want = Buffer.from(token);
    return given.length === want.length && crypto.timingSafeEqual(given, want);
  };

  const server = http.createServer((req, res) => {
    // Refuse other hostnames so a web page cannot reach this server by DNS rebinding.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return send(res, 403, { error: 'bad host' });
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    try {
      if (parts[0] !== 'api') {
        const name = parts[0] || 'index.html';
        if (parts.length > 1 || !['index.html', 'app.js', 'styles.css'].includes(name)) return send(res, 404, { error: 'not found' });
        return send(res, 200, fs.readFileSync(path.join(assets, name)), TYPES[path.extname(name)]);
      }
      if (!authorized(req, url)) return send(res, 401, { error: 'missing or wrong token' });

      if (req.method === 'POST') {
        if (parts[1] !== 'gates' || parts.length !== 4) return send(res, 404, { error: 'not found' });
        let body = '';
        req.on('data', (c) => {
          body += c;
          if (body.length > 20000) req.destroy();
        });
        req.on('end', () => {
          try {
            const { decision, comment } = JSON.parse(body || '{}');
            const run = loadRun(root, parts[2]);
            const gate = decideGate(root, run.id, parts[3], decision, { by: 'dashboard', comment: String(comment || '') });
            send(res, 200, { gate, resumed: resume(root, run) });
          } catch (e) {
            send(res, 400, { error: e.message });
          }
        });
        return;
      }

      if (parts[1] === 'events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        clients.add(res);
        return req.on('close', () => clients.delete(res));
      }
      if (parts[1] === 'sandbox') return send(res, 200, containers(root));
      if (parts[1] === 'runs' && parts.length === 2) return send(res, 200, overview(root));
      if (parts[1] === 'runs' && parts.length === 3) return send(res, 200, detail(root, parts[2]));
      if (parts[1] === 'runs' && parts[3] === 'artifact') {
        const run = loadRun(root, parts[2]);
        const file = confined(runDir(root, run.id), url.searchParams.get('path'));
        if (!file) return send(res, 404, { error: 'not found' });
        return send(res, 200, tail(file, Number(url.searchParams.get('tail')) || 0), 'text/plain');
      }
      return send(res, 404, { error: 'not found' });
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });

  // Poll rather than fs.watch: recursive watching differs between platforms.
  let last = '';
  const timer = setInterval(() => {
    if (!clients.size || !fs.existsSync(runsDir(root))) return;
    const stamp = fs.readdirSync(runsDir(root)).flatMap((id) => ['run.json', 'events.jsonl'].map((f) => {
      try {
        const s = fs.statSync(path.join(runDir(root, id), f));
        return `${id}/${f}:${s.mtimeMs}:${s.size}`;
      } catch { return ''; }
    })).join('|');
    if (stamp !== last) {
      last = stamp;
      for (const c of clients) c.write('data: changed\n\n');
    }
  }, 700);
  server.on('close', () => clearInterval(timer));
  return { server, token };
}

export function serve(root, port = 4747) {
  const { server, token } = createServer(root);
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `port ${port} is in use; pass --port <n>` : e.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    const address = `http://localhost:${server.address().port}/?t=${token}`;
    writeJson(path.join(root, '.factory', 'dashboard.json'), { url: address, pid: process.pid });
    console.log(`factory dashboard: ${address}`);
  });
}
