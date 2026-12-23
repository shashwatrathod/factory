// Board data for one repository. Every function takes the repository `root`; nothing here closes over one.
// Read-only: it never writes a file and never parses a transcript (only the cost child does that).
import fs from 'node:fs';
import path from 'node:path';
import { readJson } from './util.mjs';
import { loadConfig } from './config.mjs';
import { runDir, runsDir } from './run.mjs';
import { readRecords, readSummary } from './cost.mjs';
import { readLedger, reportData } from './ledger.mjs';
import { parseSummary, statusText, summaryFromFindings, summaryFromTriage } from '../dashboard/summary.js';
import { buildCard, buildColumns, cardParts, modelFor } from '../dashboard/board-model.js';
import { CAP, readAgentTranscript } from './transcript.mjs';
import { cacheHitRate, labelOf, medianOf, unionMs, waitingMs, waitsOf } from '../dashboard/economics-model.js';

export const IDLE = { state: 'idle', last_tick: null, current: null };
const DONE_MAX = 20;
const SETTLED = ['done', 'blocked', 'failed'];
// Artifacts in stage order; the last one that exists supplies the status line.
const LATEST = ['triage.json', 'arch/decision.md', 'arch/ARCHITECTURE.html', 'arch/ARCHITECTURE.md','spec/SPEC.md', 'verify.json', 'critique.json', 'pr-body.md'];
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const when = (c) => Date.parse(c.ended ?? c.started) || 0;

export function ledgerTotal(root) {
  try {
    const { lines } = readLedger(root);
    const usd = lines.reduce((sum, l) => sum + (typeof l.usd === 'number' ? l.usd : 0), 0);
    return { runs: lines.length, usd: r6(usd) };
  } catch (e) {
    return { runs: null, usd: null, error: e.message };
  }
}

// ---- readers: one run, each failure contained --------------------------------------------------

const parse = (text) => { try { return JSON.parse(text); } catch { return undefined; } };
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(parse).filter((e) => e && typeof e === 'object'); } catch { return []; } };

/** run.json (throws when corrupt, null when absent), events, approval gates and quality-gate results. */
function readFacts(root, id) {
  const dir = runDir(root, id);
  const run = readJson(path.join(dir, 'run.json'));
  if (!run) return null;
  const [approvals, gates] = [[], []];
  let names = [];
  try { names = fs.readdirSync(path.join(dir, 'gates')).sort(); } catch { /* no gates yet */ }
  for (const f of names) {
    let g;
    try { g = parse(fs.readFileSync(path.join(dir, 'gates', f), 'utf8')); } catch { continue; }
    if (g && f.startsWith('approval-')) approvals.push(g);
    else if (g && /^(fast|full|deep)-/.test(f)) gates.push(g);
  }
  return { run, events: lines(path.join(dir, 'events.jsonl')), approvals, gates };
}

/** The text of the comment an HTML document opens with (a doctype may stand before it), else ''. */
const openingComment = (html) => /^\s*(?:<!doctype[^>]*>\s*)?<!--([\s\S]*?)-->/i.exec(html.slice(0, 16384))?.[1].trim() ?? '';

/** In `html` format a Markdown design is a left-over, unless the architect gate asks or asked about it. */
function leftOver(dir, format) {
  if (format !== 'html') return false;
  try {
    const gate = JSON.parse(fs.readFileSync(path.join(dir, 'gates', 'approval-architect.json'), 'utf8'));
    return gate.artifact !== 'arch/ARCHITECTURE.md' || gate.status === 'rejected';
  } catch {
    return true;
  }
}

/** The first bullet of the Summary of the latest artifact, and where it came from. No fallback to an earlier file. */
function statusLine(dir, format) {
  const old = leftOver(dir, format) ? 'arch/ARCHITECTURE.md' : null;
  const from = LATEST.findLast((rel) => rel !== old && fs.existsSync(path.join(dir, rel)));
  if (!from) return null;
  try {
    const text = fs.readFileSync(path.join(dir, from), 'utf8');
    const json = from.endsWith('.json') ? JSON.parse(text) : null;
    const bullets = json ? (from === 'triage.json' ? summaryFromTriage(json) : summaryFromFindings(json.findings)) : parseSummary(from.endsWith('.html') ? openingComment(text) : text);
    const line = statusText(bullets);
    return line ? { text: line, from } : null;
  } catch {
    return null;
  }
}

/** The stored cost summary as a card field: null with none, `{ error }` when it cannot be read. */
function cardCost(root, id) {
  try {
    const s = readSummary(root, id);
    return s ? { usd: s.usd, coverage: s.coverage, as_of: s.as_of, generated: s.generated, estimate: true } : null;
  } catch (e) {
    return { error: e.message };
  }
}

const loadCfg = (root) => {
  try { return { cfg: loadConfig(root), error: null }; } catch (e) { return { cfg: null, error: e.message }; }
};

// ---- settled-card cache: keyed on the root, the run, and the files the card is made from --------------

const cache = new Map();
export const cacheKeys = () => [...cache.keys()];

function stamp(root, id, columns) {
  const dir = runDir(root, id);
  const stat = (f) => { try { const s = fs.statSync(path.join(dir, f)); return `${s.mtimeMs}:${s.size}`; } catch { return '-'; } };
  return [stat('run.json'), stat('events.jsonl'), stat('cost/summary.json'), columns.map((c) => `${c.id}:${c.stages}`).join(',')].join('|');
}

function cardOf(root, id, cfg, columns, now) {
  const key = `${root}\0${id}`;
  const format = cfg?.documents.format;
  const sig = `${stamp(root, id, columns)}|${format}`;
  const hit = cache.get(key);
  if (hit?.sig === sig) return hit;
  const f = readFacts(root, id);
  if (!f) return null;
  const card = buildCard({ ...f, columns, cost: cardCost(root, id), status_line: statusLine(runDir(root, id), format), timeoutMin: cfg?.limits.run_timeout_min }, now);
  if (!SETTLED.includes(f.run.status)) return { run: f.run, card };
  if (cache.size > 1000) cache.clear();
  cache.set(key, { sig, run: f.run, card });
  return cache.get(key);
}

/**
 * `GET /api/board`. `now` is a Date. `poller` and `refreshOf(runId)` are filled in by the cost poller.
 * One unreadable run goes to `unreadable` and the rest of the board is intact.
 */
export function buildBoard(root, { now = new Date(), poller = IDLE, refreshOf = () => null } = {}) {
  const { cfg, error } = loadCfg(root);
  const columns = buildColumns(cfg);
  const [runs, cards, unreadable] = [[], [], []];
  let ids = [];
  try { ids = fs.readdirSync(runsDir(root), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { /* no runs yet */ }
  for (const id of ids) {
    try {
      const got = cardOf(root, id, cfg, columns, now);
      if (!got) continue;
      runs.push(got.run);
      cards.push({ ...got.card, cost_refresh: refreshOf(id) });
    } catch (e) {
      unreadable.push({ id, error: e.message });
    }
  }
  cards.sort((a, b) => Date.parse(b.started) - Date.parse(a.started));
  const hidden = new Set(cards.filter((c) => c.status === 'done').sort((a, b) => when(b) - when(a)).slice(DONE_MAX).map((c) => c.id));
  const shown = cards.filter((c) => !hidden.has(c.id));
  return {
    repo: path.basename(root), error, server_now: now.toISOString(), review_queue_max: cfg?.limits.review_queue_max ?? null,
    columns: buildColumns(cfg, runs, shown), cards: shown, unreadable, hidden_done: hidden.size, ledger: ledgerTotal(root), poller,
  };
}

/** The `board` key of `GET /api/runs/:id`: the card, its rounds, per-agent rows and the stored cost split. */
export function boardOf(root, id, now = new Date(), refreshOf = () => null) {
  const { cfg } = loadCfg(root);
  const f = readFacts(root, id);
  if (!f) throw new Error(`run not found: ${id}`);
  const { card, rounds, agents } = cardParts({ ...f, columns: buildColumns(cfg), cost: cardCost(root, id), status_line: statusLine(runDir(root, id), cfg?.documents.format), timeoutMin: cfg?.limits.run_timeout_min }, now);
  let records = [];
  try { records = readRecords(root, id); } catch { /* a corrupt records file leaves the per-agent cost empty */ }
  const rows = agents.map((a) => {
    const mine = records.filter((r) => r.agent_id === a.agent_id);
    const priced = mine.filter((r) => typeof r.usd === 'number');
    return { ...a, usd: priced.length ? r6(priced.reduce((sum, r) => sum + r.usd, 0)) : null, model_seen: mine.at(-1)?.model ?? null };
  });
  let summary = null;
  try { summary = readSummary(root, id); } catch { /* the card already carries the error */ }
  const windows = [];
  for (const e of f.events) {
    if (e.type === 'stage.start') {
      for (const w of windows) w.end ??= e.ts;
      windows.push({ stage: e.stage, start: e.ts, end: null });
    } else if (e.type === 'stage.end') {
      const w = windows.findLast((x) => x.stage === e.stage && !x.end);
      if (w) w.end = e.ts;
    }
  }
  const usdOf = (groups) => Object.fromEntries(Object.entries(groups || {}).map(([k, v]) => [k, v.usd]));
  const economics = {
    by_stage: usdOf(summary?.by_stage),
    by_model: Object.fromEntries(Object.entries(summary?.by_model || {}).map(([k, v]) => [k, { usd: v.usd, tokens: v.tokens }])),
    working_ms: unionMs(rows, windows, now), waiting_ms: waitingMs(f.approvals, now), waits: waitsOf(f.approvals, now),
    cache_hit_rate: cacheHitRate(summary?.tokens), coverage: summary?.coverage ?? null, as_of: summary?.as_of ?? null, label: summary ? labelOf(summary.as_of) : null,
  };
  return { card: { ...card, cost_refresh: refreshOf(id) }, rounds, agents: rows, economics };
}

/** `GET /api/economics`: the ledger report labelled as an estimate. Reads stored files only; throws on a corrupt run.json. */
export function buildEconomics(root) {
  const d = reportData(root);
  return { label: labelOf(d.as_of), as_of: d.as_of, runs: d.runs, totals: d.totals, cache_hit_rate: cacheHitRate(d.totals.tokens), median: medianOf(d.runs) };
}

// ---- one agent: what it was asked, did and reported ------------------------------------------------

const AGENT_ID = /^[A-Za-z0-9][\w.-]*$/;
export const isAgentId = (id) => typeof id === 'string' && AGENT_ID.test(id);
const TOKENS = ['input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h'];
const sumUsd = (rows) => { const p = rows.filter((r) => typeof r.usd === 'number'); return p.length ? r6(p.reduce((s, r) => s + r.usd, 0)) : null; };

/** The description of the Agent call that started each agent (the Nth call goes with the Nth start). */
function described(events) {
  const [calls, out] = [[], new Map()];
  for (const e of events) {
    if (!e.agent_id) { if (e.type === 'hook.PreToolUse' && /^(Agent|Task)$/.test(e.data?.tool)) calls.push(e.data.description || null); } else if (e.type === 'hook.SubagentStart') out.set(e.agent_id, calls.shift() ?? null);
  }
  return out;
}

/**
 * `GET /api/runs/:id/agents/:agentId`. Null when the run's events never mention the agent. The transcript is read only
 * here, through transcript.mjs; a transcript that cannot be used leaves `unavailable` with a reason and no report.
 */
export function agentDetail(root, id, agentId, now = new Date()) {
  const f = AGENT_ID.test(id) ? readFacts(root, id) : null; // the same id syntax as a run id
  if (!f) throw new Error(`run not found: ${id}`);
  if (!f.events.some((e) => e.agent_id === agentId)) return null;
  const { cfg } = loadCfg(root);
  const row = cardParts({ ...f, columns: buildColumns(cfg), timeoutMin: cfg?.limits.run_timeout_min }, now).agents.find((a) => a.agent_id === agentId)
    ?? { agent: null, stage: null, state: 'unknown', started: null, ended: null, ms: 0 };
  let records = [];
  try { records = readRecords(root, id).filter((r) => r.agent_id === agentId); } catch { /* a corrupt records file leaves the cost empty */ }
  const stage = cfg?.pipeline.find((s) => s.id === row.stage);
  const by_model = {};
  for (const m of new Set(records.map((r) => r.model))) { const mine = records.filter((r) => r.model === m); by_model[m] = { messages: mine.length, usd: sumUsd(mine) }; }
  const tr = readAgentTranscript(root, id, agentId);
  const call = described(f.events).get(agentId);
  const none = { text: null, source: null };
  return {
    agent_id: agentId, agent: row.agent, stage: row.stage, model_configured: stage ? modelFor(stage, cfg) : null, model_seen: records.at(-1)?.model ?? null,
    state: row.state, started: row.started, ended: row.ended, ms: row.ms,
    asked: tr.asked ? { ...tr.asked, source: 'transcript' } : call ? { text: call.slice(0, CAP), truncated: call.length > CAP, source: 'description' } : none,
    did: tr.did, files: tr.files, report: tr.report ? { ...tr.report, source: 'transcript' } : none,
    tokens: records.length ? Object.fromEntries(TOKENS.map((k) => [k, records.reduce((s, r) => s + (r.tokens?.[k] || 0), 0)])) : null,
    usd: sumUsd(records), by_model, estimate: true, unavailable: tr.unavailable,
  };
}
