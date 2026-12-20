import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { assetDir, writeJson } from './util.mjs';
import { loadConfig } from './config.mjs';
import { addEvent, decideGate, listRuns, loadRun, readGate, runDir, runsDir } from './run.mjs';
import { containers } from './sandbox.mjs';
import { readSummary } from './cost.mjs';
import { folderExists, isProjectId, projectId, readRegistry, registryResolver } from './projects.mjs';
import { allEconomics, projectSummary } from './central.mjs';
import { boardOf, buildBoard, buildEconomics, ledgerTotal } from './board.mjs';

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
  return tail(file, limit && limit + 1).split('\n').filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
}

/** One row per subagent, from the whole event log, pairing its start and stop. */
export function agentRows(events) {
  const rows = new Map();
  for (const e of events) {
    const key = e.agent_id || (e.type.startsWith('hook.Subagent') ? e.agent : null);
    if (!key) continue;
    const row = rows.get(key) || { agent: null, start: e.ts, end: null, last: '', model: '' };
    if (e.agent) row.agent = e.agent;
    if (e.type === 'hook.SubagentStop') row.end = e.ts;
    if (e.data?.tool) row.last = `${e.data.tool} ${e.data.command || e.data.file || ''}`;
    if (e.model) row.model = e.model;
    rows.set(key, row);
  }
  // Stop events from the harness's own helper agents have no name and are not listed.
  return [...rows.values()].filter((row) => row.agent);
}

const gates = (root, run) => run.stages.map((s) => readGate(root, run.id, s.id)).filter(Boolean);

/** The stored cost summary shaped by `shape`, null when there is none, `{ error }` when it cannot be read. Never parses a transcript. */
function costOf(root, id, shape) {
  try {
    const s = readSummary(root, id);
    return s ? shape(s) : null;
  } catch (e) {
    return { error: e.message };
  }
}

const brief = (s) => ({ usd: s.usd, messages: s.messages, coverage: s.coverage, as_of: s.as_of, unpriced: s.unpriced, generated: s.generated });
const full = (s) => ({
  summary: { ...brief(s), problems: s.problems, tokens: s.tokens, transcripts: s.transcripts, skipped_lines: s.skipped_lines },
  by_stage: s.by_stage, by_agent: s.by_agent, by_model: s.by_model, coverage: s.coverage,
});

function overview(root) {
  let cfg = null;
  let error = null;
  try { cfg = loadConfig(root); } catch (e) { error = e.message; }
  return {
    repo: path.basename(root),
    error,
    review_queue_max: cfg?.limits.review_queue_max ?? null,
    runs: listRuns(root).map((r) => ({ ...r, gates: gates(root, r), cost: costOf(root, r.id, brief) })),
    ledger: ledgerTotal(root),
  };
}

export function detail(root, id) {
  const run = loadRun(root, id);
  const dir = runDir(root, id);
  const verdicts = fs.readdirSync(path.join(dir, 'gates'))
    .filter((f) => /^(fast|full|deep)-/.test(f))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, 'gates', f), 'utf8')))
    .sort((a, b) => a.ts.localeCompare(b.ts));
  const all = events(root, id, 0);
  const history = all.filter((e) => e.type === 'verdict');
  return { ...run, gates: gates(root, run), verdicts, history, agents: agentRows(all), events: all.slice(-300), artifacts: artifacts(dir).filter((f) => !/^(templates|cost)\//.test(f)), cost: costOf(root, id, full) };
}

/**
 * After a decision on an unattended run, nothing is waiting, so start a headless session in that project's root.
 * `dashboard.allow_resume` decides; unset means no in central mode and yes in single-project mode.
 */
function resume(root, run, central) {
  let cfg;
  try {
    cfg = loadConfig(root);
  } catch (e) {
    if (central) return false;
    throw e;
  }
  const template = cfg.dashboard.resume_command;
  const allow = cfg.dashboard.allow_resume;
  if (!(typeof allow === 'boolean' ? allow : !central) || !run.unattended || !template?.length) return false;
  const [cmd, ...args] = template.map((a) => a.replaceAll('{id}', run.id));
  const out = fs.openSync(path.join(runDir(root, run.id), 'logs', 'resume.log'), 'a');
  const child = spawn(cmd, args, { cwd: root, detached: true, stdio: ['ignore', out, out] });
  child.on('error', (e) => addEvent(root, run.id, 'resume.failed', { error: e.message }));
  child.unref();
  addEvent(root, run.id, 'resume.spawned', { command: cmd });
  return true;
}

/**
 * `opts`: `central` serves every registered project (`root` is then null) and only the prefixed routes
 * `/api/p/<id>/...`; `resolve(id) -> root | null` and `list() -> [{id, name, root}]` default to the registry.
 * Single-project mode builds a resolver with exactly one project and also keeps the unprefixed routes.
 * `stampMs` and `now` are test seams.
 */
export function createServer(root, token = crypto.randomBytes(18).toString('base64url'), opts = {}) {
  const { central = false, stampMs = 700, now = () => new Date() } = opts;
  const only = central ? null : projectId(root);
  const registry = central ? registryResolver() : null;
  const resolve = opts.resolve || (central ? registry.resolve : (id) => (id === only ? root : null));
  const list = opts.list || (central ? registry.list : () => [{ id: only, name: path.basename(root), root }]);
  const assets = assetDir('dashboard');
  const clients = new Set();
  const classic = ['index.html', 'app.js', 'markdown.js', 'styles.css'];
  const modules = ['summary.js', 'board-model.js', 'economics-model.js'];
  const files = central ? modules : [...classic, ...modules];
  const missing = { error: 'not found' };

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
    try {
      const url = new URL(req.url, 'http://localhost');
      const raw = url.pathname.split('/').filter(Boolean);
      let parts = null;
      try { parts = raw.map(decodeURIComponent); } catch { /* a malformed % sequence is a 404 below */ }
      if ((raw[0] === 'api' || parts?.[0] === 'api') && !authorized(req, url)) return send(res, 401, { error: 'missing or wrong token' });
      if (!parts) return send(res, 404, missing);
      if (parts[0] !== 'api') {
        const name = parts[0] || 'index.html';
        if (parts.length > 1 || !files.includes(name)) return send(res, 404, missing);
        return send(res, 200, fs.readFileSync(path.join(assets, name)), TYPES[path.extname(name)]);
      }

      if (parts[1] === 'projects') {
        if (req.method !== 'GET' || parts.length > 3 || (parts.length === 3 && parts[2] !== 'economics')) return send(res, 404, missing);
        if (parts[2]) return send(res, 200, allEconomics(list()));
        const at = now();
        const projects = list().map((p) => projectSummary(p, at));
        return send(res, 200, central ? { mode: 'central', server_now: at.toISOString(), projects } : { mode: 'single', projects });
      }

      // Every other route belongs to one project: `/api/p/<id>/...`, or `/api/...` in single-project mode.
      const prefixed = parts[1] === 'p';
      if (!prefixed && central) return send(res, 404, missing);
      const id = prefixed ? parts[2] : only;
      const rest = parts.slice(prefixed ? 3 : 1);
      if (!isProjectId(id)) return send(res, 404, missing);
      const dir = resolve(id);
      if (!dir) return send(res, 404, missing);
      if ((prefixed || central) && !folderExists(dir)) return send(res, 404, { error: 'project unavailable' });

      if (req.method === 'POST') {
        if (rest[0] !== 'gates' || rest.length !== 3) return send(res, 404, missing);
        let body = '';
        req.on('data', (c) => {
          body += c;
          if (body.length > 20000) req.destroy();
        });
        req.on('end', () => {
          try {
            const { decision, comment } = JSON.parse(body || '{}');
            if (decision === 'reject' && !String(comment ?? '').trim()) return send(res, 400, { error: 'comment required' });
            const run = loadRun(dir, rest[1]);
            const gate = decideGate(dir, run.id, rest[2], decision, { by: 'dashboard', comment: String(comment || '') });
            send(res, 200, { gate, resumed: resume(dir, run, central) });
          } catch (e) {
            send(res, 400, { error: e.message });
          }
        });
        return;
      }

      if (rest[0] === 'events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        clients.add(res);
        return req.on('close', () => clients.delete(res));
      }
      if (rest[0] === 'sandbox') return send(res, 200, containers(dir));
      if (rest[0] === 'runs' && rest.length === 1) return send(res, 200, overview(dir));
      if (rest[0] === 'board' && rest.length === 1) return send(res, 200, buildBoard(dir, { now: now() }));
      if (rest[0] === 'economics' && rest.length === 1) return send(res, 200, buildEconomics(dir));
      if (rest[0] === 'runs' && rest.length === 2) return send(res, 200, { ...detail(dir, rest[1]), board: boardOf(dir, rest[1], now()) });
      if (rest[0] === 'runs' && rest[2] === 'artifact') {
        const run = loadRun(dir, rest[1]);
        const file = confined(runDir(dir, run.id), url.searchParams.get('path'));
        if (!file) return send(res, 404, missing);
        return send(res, 200, tail(file, Number(url.searchParams.get('tail')) || 0), 'text/plain');
      }
      return send(res, 404, missing);
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });

  // Poll rather than fs.watch: recursive watching differs between platforms.
  let last = '';
  const timer = setInterval(() => {
    if (central || !clients.size || !fs.existsSync(runsDir(root))) return;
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
  }, stampMs);
  server.on('close', () => clearInterval(timer));
  return { server, token };
}

function listen(server, port, token, onListening) {
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `port ${port} is in use; pass --port <n>` : e.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    const address = `http://localhost:${server.address().port}/?t=${token}`;
    onListening?.(address);
    console.log(`factory dashboard: ${address}`);
  });
}

export function serve(root, port = 4747) {
  const { server, token } = createServer(root);
  listen(server, port, token, (address) => writeJson(path.join(root, '.factory', 'dashboard.json'), { url: address, pid: process.pid }));
}

/** One server for every registered project. Reads no repository config and writes no dashboard.json. */
export function serveAll(port = 4747) {
  readRegistry(); // an unreadable registry stops the command before it listens
  const { server, token } = createServer(null, undefined, { central: true });
  listen(server, port, token);
}
