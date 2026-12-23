import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { assetDir, readJson, writeJson } from './util.mjs';
import { loadConfig } from './config.mjs';
import { addEvent, decideGate, listRuns, loadRun, readGate, runDir, runsDir } from './run.mjs';
import { containers } from './sandbox.mjs';
import { readSummary } from './cost.mjs';
import { folderExists, isProjectId, projectId, readRegistry, registryResolver } from './projects.mjs';
import { allEconomics, projectSummary } from './central.mjs';
import { agentDetail, boardOf, buildBoard, buildEconomics, isAgentId, ledgerTotal } from './board.mjs';
import { createPoller } from './cost-poller.mjs';
import { documentsView, gateVersion, refusePage, repositoryDoc, servePage } from './pages.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const TEXT = /\.(md|json|jsonl|log|txt)$/;
const LIVE = ['running', 'awaiting_human', 'pr_open'];

/** Ids of the runs in `root` whose status is one of `want`, sorted. An unreadable run.json is skipped. */
function idsWhere(root, want) {
  let names = [];
  try { names = fs.readdirSync(runsDir(root)).sort(); } catch { return []; }
  return names.filter((id) => {
    try { return want.includes(readJson(path.join(runDir(root, id), 'run.json'))?.status); } catch { return false; }
  });
}

/**
 * One look at a project's run files: `changed` when a run.json or events.jsonl moved, `runs` (sorted) whose
 * cost/summary.json mtime moved since the last look. `st` keeps the last stamp and mtimes; the first look
 * (`st.costs` null) is a baseline and reports no cost change. Null when the runs folder cannot be read.
 */
function sweep(root, st) {
  let names;
  try { names = fs.readdirSync(runsDir(root)); } catch { return null; }
  const costs = new Map();
  const stat = (id, ...f) => { try { return fs.statSync(path.join(runDir(root, id), ...f)); } catch { return null; } };
  const stamp = names.flatMap((id) => ['run.json', 'events.jsonl'].map((f) => {
    const s = stat(id, f);
    return s ? `${id}/${f}:${s.mtimeMs}:${s.size}` : '';
  })).join('|');
  for (const id of names) {
    const s = stat(id, 'cost', 'summary.json');
    if (s) costs.set(id, s.mtimeMs);
  }
  const runs = st.costs ? [...costs].filter(([id, m]) => st.costs.get(id) !== m).map(([id]) => id).sort() : [];
  const changed = stamp !== st.stamp;
  Object.assign(st, { stamp, costs });
  return { changed, runs };
}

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

/** `page` (`{ project, token }`) is what page addresses are made from; without it `pages` are empty. */
export function detail(root, id, page) {
  const run = loadRun(root, id);
  const dir = runDir(root, id);
  const verdicts = fs.readdirSync(path.join(dir, 'gates'))
    .filter((f) => /^(fast|full|deep)-/.test(f))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, 'gates', f), 'utf8')))
    .sort((a, b) => a.ts.localeCompare(b.ts));
  const all = events(root, id, 0);
  const history = all.filter((e) => e.type === 'verdict');
  return { ...run, gates: gates(root, run), verdicts, history, agents: agentRows(all), events: all.slice(-300), artifacts: artifacts(dir).filter((f) => !/^(templates|cost)\//.test(f)), cost: costOf(root, id, full), ...documentsView(root, id, page) };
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
 * `refresh(runId, root) -> ChildProcess` (default: the bundled CLI's `cost`), `tickMs`, `killMs`, `skipMs`, `pingMs`,
 * `stampMs`, `now` and `readFile` (reads a served page file) are test seams.
 */
export function createServer(root, token = crypto.randomBytes(18).toString('base64url'), opts = {}) {
  const { central = false, stampMs = 700, pingMs = 25000, tickMs = 5000, now = () => new Date() } = opts;
  const only = central ? null : projectId(root);
  const registry = central ? registryResolver() : null;
  const resolve = opts.resolve || (central ? registry.resolve : (id) => (id === only ? root : null));
  const list = opts.list || (central ? registry.list : () => [{ id: only, name: path.basename(root), root }]);
  const assets = assetDir('dashboard');
  // Open event streams, each with its scope: `single`, `all` (the All-projects page) or one project id.
  const clients = new Map();
  const files = ['markdown.js', 'summary.js', 'board-model.js', 'economics-model.js', 'board.html', 'board.js', 'drawer.js', 'economics.js', 'board.css', 'nav.js', 'projects.js', 'shell.js', 'icons.js', 'agents.js'];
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

  // The token in the address serves reads and event streams only; a decision needs the header.
  const authorized = (req, url) => {
    const given = Buffer.from(String(req.headers['x-factory-token'] || (req.method === 'GET' && url.searchParams.get('t')) || ''));
    const want = Buffer.from(token);
    return given.length === want.length && crypto.timingSafeEqual(given, want);
  };

  // ---- live updates: change stamps per stream scope, pings, and the cost poller ----------------
  const states = new Map(); // scope -> Map(project id -> { stamp, costs, root })
  const statesOf = (scope) => states.get(scope) ?? states.set(scope, new Map()).get(scope);
  let liveCache = { at: 0, projects: [] };

  /** Projects with a running, awaiting_human or pr_open run. Re-read at most every `tickMs`. */
  const liveProjects = () => {
    if (Date.now() - liveCache.at >= tickMs) liveCache = { at: Date.now(), projects: list().filter((p) => folderExists(p.root) && idsWhere(p.root, LIVE).length) };
    return liveCache.projects;
  };
  /** The projects a stream is told about: the one project, a live project (All page), or the stream's own project. */
  const trackedOf = (scope) => {
    if (scope === 'single') return [{ id: only, root }];
    if (scope === 'all') return liveProjects();
    const dir = resolve(scope);
    return dir && folderExists(dir) ? [{ id: scope, root: dir }] : [];
  };
  const tell = (scope, text) => {
    for (const [res, s] of clients) if (s === scope) res.write(text);
  };

  /** The first stream of a scope takes a cost baseline, so a summary rewritten just after connecting is still reported. */
  function baseline(scope) {
    if ([...clients.values()].includes(scope)) return;
    const mine = statesOf(scope);
    for (const p of trackedOf(scope)) {
      const probe = { stamp: '', costs: null };
      sweep(p.root, probe);
      mine.set(p.id, Object.assign(mine.get(p.id) ?? { stamp: '', root: p.root }, { costs: probe.costs }));
    }
  }

  /** Pushes what changed in one project to one scope: `changed` (tagged in central mode) and `event: cost`. False when unreadable. */
  function look(scope, id, st) {
    const out = sweep(st.root, st);
    if (!out) return false;
    if (out.changed) tell(scope, `data: changed${central ? `:${id}` : ''}\n\n`);
    if (out.runs.length) tell(scope, `event: cost\ndata: ${JSON.stringify(central ? { project: id, runs: out.runs } : { runs: out.runs })}\n\n`);
    return true;
  }

  const open = (req, res, scope) => {
    baseline(scope);
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write('retry: 2000\n\n');
    clients.set(res, scope);
    return req.on('close', () => clients.delete(res));
  };

  // Poll rather than fs.watch: recursive watching differs between platforms.
  const stamps = setInterval(() => {
    try {
      const active = new Set(clients.values());
      if (central) for (const scope of [...states.keys()]) if (!active.has(scope)) states.delete(scope);
      for (const scope of active) {
        const mine = statesOf(scope);
        const tracked = trackedOf(scope);
        // A project that just left the set gets one last look, so the change that ended its last live run is still pushed.
        for (const [id, st] of mine) {
          if (tracked.some((p) => p.id === id)) continue;
          look(scope, id, st);
          mine.delete(id);
        }
        for (const p of tracked) {
          const st = mine.get(p.id) ?? mine.set(p.id, { stamp: '', costs: null, root: p.root }).get(p.id);
          if (!look(scope, p.id, st) && central) mine.delete(p.id); // a vanished folder is dropped, not an error
        }
      }
    } catch { /* an unreadable registry skips this tick */ }
  }, stampMs);
  const pings = setInterval(() => { for (const res of clients.keys()) res.write(': ping\n\n'); }, pingMs);

  /** Runs of the projects being viewed that need a cost refresh, in registry then run order. Empty with no browser connected. */
  const pending = () => {
    if (!clients.size) return [];
    const scopes = new Set(clients.values());
    const projects = !central ? [{ id: only, root }] : scopes.has('all') ? list() : [...scopes].map((id) => ({ id, root: resolve(id) }));
    // Running runs come first. Only when none of the viewed projects has one, every other run that has no cost summary
    // yet (a task waiting for review, a finished one) gets one look and then rests for `skipMs`, so its cost shows
    // without anyone running `factoryctl cost`.
    const unpriced = (r, id) => { try { return !readSummary(r, id); } catch { return false; } };
    const there = projects.filter((p) => p.root && folderExists(p.root));
    const running = there.flatMap((p) => idsWhere(p.root, ['running']).map((run) => ({ project: p.id, root: p.root, run })));
    if (running.length) return running;
    return there.flatMap((p) => idsWhere(p.root, ['awaiting_human', 'pr_open', 'blocked', 'failed', 'done']).filter((id) => unpriced(p.root, id)).map((run) => ({ project: p.id, root: p.root, run, once: true })));
  };
  const poller = createPoller({ pending, refresh: opts.refresh, tickMs, killMs: opts.killMs, skipMs: opts.skipMs, now });

  const server = http.createServer((req, res) => {
    // Decided on the address as sent: every answer under it is sealed, and none of them takes the token.
    const page = req.url.startsWith('/page/');
    // Refuse other hostnames so a web page cannot reach this server by DNS rebinding.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return page ? refusePage(res, 403, 'bad host') : send(res, 403, { error: 'bad host' });
    if (page) {
      try {
        return servePage(req, res, { token, resolve, readFile: opts.readFile });
      } catch {
        return refusePage(res, 404, 'not found');
      }
    }
    try {
      const url = new URL(req.url, 'http://localhost');
      const raw = url.pathname.split('/').filter(Boolean);
      let parts = null;
      try { parts = raw.map(decodeURIComponent); } catch { /* a malformed % sequence is a 404 below */ }
      if ((raw[0] === 'api' || parts?.[0] === 'api') && !authorized(req, url)) return send(res, 401, { error: 'missing or wrong token' });
      if (!parts) return send(res, 404, missing);
      if (central && parts[1] === 'events' && parts[0] === 'api' && parts.length === 2 && req.method === 'GET') return open(req, res, 'all');
      if (parts[0] !== 'api') {
        // `/` is the board. Both modes serve the same page files.
        const name = parts[0] || 'board.html';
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
            const { decision, comment, version } = JSON.parse(body || '{}');
            if (decision === 'reject' && !String(comment ?? '').trim()) return send(res, 400, { error: 'comment required' });
            const run = loadRun(dir, rest[1]);
            // Only a waiting gate: a decided one keeps its own message from decideGate.
            if (version !== undefined && readGate(dir, run.id, rest[2])?.status === 'pending' && version !== gateVersion(dir, run.id, rest[2])) {
              return send(res, 409, { error: 'the document changed since you opened it; reload and read it again' });
            }
            const gate = decideGate(dir, run.id, rest[2], decision, { by: 'dashboard', comment: String(comment || '') });
            send(res, 200, { gate, resumed: resume(dir, run, central) });
          } catch (e) {
            send(res, 400, { error: e.message });
          }
        });
        return;
      }

      if (rest[0] === 'events') return open(req, res, central ? id : 'single');
      if (rest[0] === 'sandbox') return send(res, 200, containers(dir));
      if (rest[0] === 'runs' && rest.length === 1) return send(res, 200, overview(dir));
      if (rest[0] === 'board' && rest.length === 1) return send(res, 200, buildBoard(dir, { now: now(), poller: poller.view(id), refreshOf: (run) => poller.refreshOf(id, run) }));
      if (rest[0] === 'economics' && rest.length === 1) return send(res, 200, buildEconomics(dir));
      if (rest[0] === 'runs' && rest.length === 2) return send(res, 200, { ...detail(dir, rest[1], { project: id, token }), board: boardOf(dir, rest[1], now(), (run) => poller.refreshOf(id, run)) });
      if (rest[0] === 'runs' && rest[2] === 'agents') {
        if (rest.length !== 4 || !isAgentId(rest[3])) return send(res, 404, missing);
        const one = agentDetail(dir, rest[1], rest[3], now());
        return one ? send(res, 200, one) : send(res, 404, missing);
      }
      if (rest[0] === 'runs' && rest[2] === 'artifact') {
        const run = loadRun(dir, rest[1]);
        if (url.searchParams.has('doc')) {
          const text = repositoryDoc(dir, run, url.searchParams.get('doc'));
          return text === null ? send(res, 404, missing) : send(res, 200, text, 'text/plain');
        }
        const file = confined(runDir(dir, run.id), url.searchParams.get('path'));
        if (!file) return send(res, 404, missing);
        return send(res, 200, tail(file, Number(url.searchParams.get('tail')) || 0), 'text/plain');
      }
      return send(res, 404, missing);
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });

  // Closing stops the timers and kills a live cost child at once, even while event streams keep the socket open.
  const stop = () => {
    clearInterval(stamps);
    clearInterval(pings);
    poller.stop();
  };
  const close = server.close.bind(server);
  server.close = (cb) => { stop(); return close(cb); };
  server.on('close', stop);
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
