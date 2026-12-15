import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { now, readJson, writeFile, writeJson } from './util.mjs';
import { loadRun, runDir } from './run.mjs';
import { loadConfig } from './config.mjs';
import { KINDS, priceTable, lookup, rawUsd, isLong, messageUsd } from './pricing.mjs';

export const LOCK_STALE_MS = 30000;
const SAFE = /^[A-Za-z0-9][\w.-]*$/;
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const sha1 = (data) => crypto.createHash('sha1').update(data).digest('hex');
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const zero = () => Object.fromEntries(KINDS.map((k) => [k, 0]));
const text = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
const size = (file) => { try { return fs.statSync(file).size; } catch { return null; } };

export const costDir = (root, id) => path.join(runDir(root, id), 'cost');
const at = (root, id, name) => path.join(costDir(root, id), name);

/** The stored summary, or null when there is none. Throws on a corrupt file. */
export const readSummary = (root, id) => readJson(at(root, id, 'summary.json'), null);

export function readRecords(root, id) {
  const t = text(at(root, id, 'records.jsonl'));
  return t ? t.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}

// ---- lock ------------------------------------------------------------------------------------

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function acquire(dir, waitMs) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'refresh.lock');
  const token = crypto.randomBytes(8).toString('hex');
  const deadline = Date.now() + waitMs;
  let tookOver = false; // one takeover attempt per call, so the deadline below is always reached
  for (;;) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, token }));
      fs.closeSync(fd);
      return { file, token };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    const age = Date.now() - (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > LOCK_STALE_MS && !tookOver) {
      tookOver = true;
      try { fs.renameSync(file, `${file}.stale.${process.pid}`); fs.unlinkSync(`${file}.stale.${process.pid}`); } catch { /* another caller won the takeover, or it cannot be removed */ }
      continue;
    }
    if (Date.now() >= deadline) return null;
    sleep(50);
  }
}

function release({ file, token }) {
  try {
    if (JSON.parse(fs.readFileSync(file, 'utf8')).token === token) fs.unlinkSync(file);
  } catch { /* already gone */ }
}

// ---- run context: events, price table, transcript discovery ------------------------------------

function context(root, run, claudeDir) {
  let buf = Buffer.alloc(0);
  try { buf = fs.readFileSync(path.join(runDir(root, run.id), 'events.jsonl')); } catch { /* no events yet */ }
  const sessions = new Map();
  const agents = new Map();
  const windows = [];
  for (const line of buf.toString('utf8').split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (!isMap(e)) continue;
    const t = Date.parse(e.ts);
    const session = typeof e.data?.session === 'string' && SAFE.test(e.data.session) ? e.data.session : null;
    if (session) sessions.set(session, Math.max(sessions.get(session) ?? -Infinity, Number.isFinite(t) ? t : -Infinity));
    if (typeof e.agent_id === 'string' && SAFE.test(e.agent_id)) {
      const a = agents.get(e.agent_id) ?? agents.set(e.agent_id, { first: t, session: null, agent: null }).get(e.agent_id);
      a.session ??= session;
      if (e.type === 'hook.SubagentStart' && typeof e.agent === 'string') a.agent ??= e.agent;
    }
    if (!Number.isFinite(t) || typeof e.stage !== 'string') continue;
    if (e.type === 'stage.start') {
      windows.forEach((w) => { if (w.end === Infinity) w.end = t; });
      windows.push({ stage: e.stage, start: t, end: Infinity });
    } else if (e.type === 'stage.end') {
      const w = windows.findLast((x) => x.stage === e.stage && x.end === Infinity);
      if (w) w.end = t;
    }
  }
  const stageAt = (t) => {
    let best = null;
    for (const w of windows) if (w.start <= t && t <= w.end && (!best || w.start >= best.start)) best = w;
    return best ? best.stage : 'unattributed';
  };

  const projects = path.join(claudeDir, 'projects');
  let dirs = [];
  try { dirs = fs.readdirSync(projects).sort(); } catch { /* no projects directory */ }
  const find = (rel) => dirs.map((d) => path.join(projects, d, rel)).find((p) => fs.statSync(p, { throwIfNoEntry: false })?.isFile()) ?? null;
  const files = [];
  const sessionsMissing = [];
  const agentsMissing = [];
  for (const s of [...sessions.keys()].sort()) {
    const p = find(`${s}.jsonl`);
    if (p) files.push({ path: p, kind: 'main', session: s, agent_id: null });
    else sessionsMissing.push(s);
  }
  for (const id of [...agents.keys()].sort()) {
    const a = agents.get(id);
    const p = a.session && find(path.join(a.session, 'subagents', `agent-${id}.jsonl`));
    if (p) files.push({ path: p, kind: 'agent', session: a.session, agent_id: id });
    else agentsMissing.push(id);
  }

  let cfg = {};
  const extra = [];
  try { cfg = loadConfig(root); } catch (e) { extra.push(`config could not be loaded: ${String(e.message).split('\n')[0]}`); }
  const { table, problems } = priceTable(cfg);
  problems.push(...extra);
  return {
    created: Date.parse(run.created), sessions, agents, stageAt, files, sessionsMissing, agentsMissing,
    table, problems, hash: sha1(JSON.stringify(table)), eventsSize: buf.length,
  };
}

// ---- state -----------------------------------------------------------------------------------

function loadState(root, id) {
  try {
    const st = JSON.parse(fs.readFileSync(at(root, id, 'state.json'), 'utf8'));
    if (st.version !== 1 || !isMap(st.files) || size(at(root, id, 'records.jsonl')) !== st.records_bytes) return null;
    return st;
  } catch {
    return null;
  }
}

function headOf(file, offset) {
  if (!offset) return null;
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.min(offset, 256));
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return sha1(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
}

/** Nothing changed since the last refresh: no lock, no transcript read, no write. */
function unchanged(root, run, ctx) {
  const st = loadState(root, run.id);
  if (!st || st.price_hash !== ctx.hash || st.events_size !== ctx.eventsSize) return null;
  if (!ctx.files.every((f) => st.files[f.path] && size(f.path) === st.files[f.path].size)) return null;
  let s = null;
  try { s = readSummary(root, run.id); } catch { /* corrupt: do the full path */ }
  // 'kept' when a transcript of the state has vanished: its records stay, and nothing else is new
  const gone = vanished(st, ctx).length > 0;
  return s && { status: gone ? 'kept' : 'unchanged', ...(gone && { reason: 'missing_transcript' }), run: run.id, messages: s.messages, coverage: s.coverage, usd: s.usd, bytes_read: 0, added: 0 };
}

/** State entries whose transcript is no longer discovered. They keep their entry and their records. */
const vanished = (st, ctx) => Object.keys(st.files).filter((p) => !ctx.files.some((f) => f.path === p));

// ---- reading and parsing -------------------------------------------------------------------------

/** Reads the new complete lines of one file into `recs`. Returns the new state entry and what was read. */
function readFile(f, prev, ctx, recs) {
  const fd = fs.openSync(f.path, 'r');
  let buf;
  let total;
  const from = prev?.offset ?? 0;
  try {
    total = fs.fstatSync(fd).size;
    buf = Buffer.alloc(Math.max(0, total - from));
    for (let got = 0; got < buf.length;) {
      const n = fs.readSync(fd, buf, got, buf.length - got, from + got);
      if (!n) break;
      got += n;
    }
  } finally {
    fs.closeSync(fd);
  }
  const agent = f.kind === 'agent' ? ctx.agents.get(f.agent_id) : null;
  const windowEnd = ctx.sessions.get(f.session);
  const end = buf.lastIndexOf(10) + 1; // a trailing partial line stays for the next call
  let malformed = prev?.malformed ?? 0;
  let added = 0;
  let pos = 0;

  const take = (line) => {
    let o;
    try { o = JSON.parse(line); } catch { malformed++; return false; }
    const m = o?.message;
    if (o?.type !== 'assistant' || typeof m?.id !== 'string' || !isMap(m.usage) || typeof m.model !== 'string' || m.model === '<synthetic>') return false;
    const t = Date.parse(o.timestamp);
    const timed = Number.isFinite(t);
    if (f.kind === 'main' && timed) {
      if (t < ctx.created) return false;
      if (t > windowEnd) return true; // pending: counts once a later event extends the window
    }
    const u = m.usage;
    const cc = isMap(u.cache_creation);
    const tokens = {
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      cache_read: num(u.cache_read_input_tokens),
      cache_write_5m: num(cc ? u.cache_creation.ephemeral_5m_input_tokens : u.cache_creation_input_tokens),
      cache_write_1h: cc ? num(u.cache_creation.ephemeral_1h_input_tokens) : 0,
    };
    if (recs.has(m.id) && tokens.output < recs.get(m.id).tokens.output) return false;
    recs.set(m.id, {
      id: m.id,
      ts: timed ? new Date(t).toISOString() : null,
      session: f.session,
      agent_id: f.agent_id,
      agent: agent ? agent.agent ?? 'unknown' : 'orchestrator',
      stage: agent ? (Number.isFinite(agent.first) ? ctx.stageAt(agent.first) : 'unattributed') : timed ? ctx.stageAt(t) : 'unattributed',
      model: m.model,
      speed: typeof u.speed === 'string' ? u.speed : 'standard',
      tokens,
      usd: null,
    });
    added++;
    return false;
  };

  while (pos < end) {
    const nl = buf.indexOf(10, pos);
    const line = buf.toString('utf8', pos, nl).replace(/\r$/, '');
    if (line && take(line)) break;
    pos = nl + 1;
  }
  const offset = from + pos;
  return { added, bytes: buf.length, entry: { kind: f.kind, session: f.session, agent_id: f.agent_id, offset, size: total, head: headOf(f.path, offset), malformed } };
}

// ---- summary ---------------------------------------------------------------------------------

function summarize(run, ctx, recs, files) {
  const acc = () => ({ messages: 0, tokens: zero(), raw: null });
  const bump = (a, r, x) => {
    a.messages++;
    KINDS.forEach((k) => { a.tokens[k] += r.tokens[k]; });
    if (x !== null) a.raw = (a.raw ?? 0) + x;
  };
  const fin = (a) => ({ messages: a.messages, tokens: a.tokens, usd: a.raw === null ? null : r6(a.raw) });
  const total = acc();
  const maps = { stage: {}, agent: {}, model: {}, bucket: {} };
  const unpriced = new Set();
  for (const r of recs) {
    const long = isLong(r.tokens);
    const x = rawUsd(ctx.table, r.model, r.tokens, r.speed, long);
    if (x === null) unpriced.add(r.model);
    bump(total, r, x);
    bump((maps.stage[r.stage] ??= acc()), r, x);
    bump((maps.agent[r.agent] ??= acc()), r, x);
    bump((maps.model[r.model] ??= acc()), r, x);
    bump((maps.bucket[`${r.model}\0${r.speed}\0${long}`] ??= Object.assign(acc(), { model: r.model, speed: r.speed, long })), r, x);
  }
  const group = (m) => Object.fromEntries(Object.keys(m).sort().map((k) => [k, fin(m[k])]));
  const transcripts = Object.keys(files).length;
  const assumed = new Set();
  for (const m of Object.keys(maps.model)) {
    const hit = lookup(ctx.table, m);
    if (hit?.entry.cache_read_assumed) assumed.add(`${hit.id}.cache_read`);
  }
  const t = fin(total);
  return {
    version: 1,
    run: run.id,
    generated: null,
    as_of: ctx.table.as_of,
    coverage: !transcripts ? 'none' : ctx.sessionsMissing.length || ctx.agentsMissing.length ? 'partial' : 'full',
    transcripts,
    sessions_missing: ctx.sessionsMissing,
    agents_missing: ctx.agentsMissing,
    messages: t.messages,
    skipped_lines: { malformed: Object.values(files).reduce((n, f) => n + f.malformed, 0) },
    tokens: t.tokens,
    usd: !transcripts ? null : t.usd === null && !t.messages ? 0 : t.usd,
    unpriced: [...unpriced].sort(),
    assumed: [...assumed].sort(),
    problems: ctx.problems,
    by_stage: group(maps.stage),
    by_agent: group(maps.agent),
    by_model: group(maps.model),
    models: Object.keys(maps.bucket).sort().map((k) => ({ model: maps.bucket[k].model, speed: maps.bucket[k].speed, long: maps.bucket[k].long, ...fin(maps.bucket[k]) })),
  };
}

// ---- refresh ---------------------------------------------------------------------------------

function refreshLocked(root, run, ctx, force) {
  const id = run.id;
  let st = loadState(root, id);
  let rebuild = force || !st;
  if (!rebuild) {
    const gone = new Set(vanished(st, ctx));
    rebuild = Object.entries(st.files).some(([p, e]) => !gone.has(p) && (size(p) < e.offset || headOf(p, e.offset) !== e.head));
  }
  if (rebuild) st = null;
  const map = new Map(st ? readRecords(root, id).map((r) => [r.id, r]) : []);
  const files = {};
  let bytes = 0;
  let added = 0;
  for (const f of ctx.files) {
    const prev = st?.files[f.path];
    if (prev && prev.size === size(f.path) && st.events_size === ctx.eventsSize) {
      files[f.path] = prev;
      continue;
    }
    const r = readFile(f, prev, ctx, map);
    files[f.path] = r.entry;
    bytes += r.bytes;
    added += r.added;
  }
  const missing = st ? vanished(st, ctx) : [];
  for (const p of missing) files[p] = st.files[p];
  const recs = [...map.values()].sort((a, b) => (a.ts === b.ts ? (a.id < b.id ? -1 : 1) : a.ts === null ? 1 : b.ts === null ? -1 : a.ts < b.ts ? -1 : 1));
  for (const r of recs) r.usd = messageUsd(ctx.table, r.model, r.tokens, r.speed);
  const summary = summarize(run, ctx, recs, files);

  let old = null;
  try { old = readSummary(root, id); } catch { /* a corrupt summary is replaced */ }
  const result = (status, s, reason) => ({ status, ...(reason && { reason }), run: id, messages: s.messages, coverage: s.coverage, usd: s.usd, bytes_read: bytes, added });
  if (old && !force && rebuild && (summary.messages < old.messages || summary.transcripts < old.transcripts)) return result('kept', old, 'downgrade');

  const recText = recs.map((r) => JSON.stringify(r) + '\n').join('');
  let wrote = false;
  if (text(at(root, id, 'records.jsonl')) !== recText) { writeFile(at(root, id, 'records.jsonl'), recText); wrote = true; }
  const same = old && JSON.stringify({ ...old, generated: null }) === JSON.stringify(summary);
  if (same) summary.generated = old.generated;
  else { summary.generated = now(); writeJson(at(root, id, 'summary.json'), summary); wrote = true; }
  const next = JSON.stringify({ version: 1, price_hash: ctx.hash, events_size: ctx.eventsSize, records_bytes: Buffer.byteLength(recText), records: recs.length, files }, null, 2) + '\n';
  if (text(at(root, id, 'state.json')) !== next) writeFile(at(root, id, 'state.json'), next);
  return wrote ? result('updated', summary) : missing.length ? result('kept', summary, 'missing_transcript') : result('unchanged', summary);
}

/**
 * Parses the run's transcripts into cost/records.jsonl and cost/summary.json, reading only new bytes.
 * Synchronous, silent, safe to call repeatedly and from several processes.
 */
export function refreshCost(root, runId, opts = {}) {
  const { claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), force = false, waitMs = 0 } = opts;
  const run = loadRun(root, runId);
  const ctx = context(root, run, claudeDir);
  if (!force) {
    const quick = unchanged(root, run, ctx);
    if (quick) return quick;
  }
  const lock = acquire(costDir(root, run.id), waitMs);
  if (!lock) return { status: 'busy', run: run.id, messages: null, coverage: null, usd: null, bytes_read: 0, added: 0 };
  try {
    return refreshLocked(root, run, ctx, force);
  } finally {
    release(lock);
  }
}
