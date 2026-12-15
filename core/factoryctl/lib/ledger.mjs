import fs from 'node:fs';
import path from 'node:path';
import { now } from './util.mjs';
import { listRuns } from './run.mjs';
import { loadConfig } from './config.mjs';
import { readSummary, refreshCost } from './cost.mjs';
import { KINDS, priceTable, lookup, repriceRows } from './pricing.mjs';

const SETTLED = ['done', 'blocked', 'failed'];
const r6 = (x) => Math.round(x * 1e6) / 1e6;

export const ledgerPath = (root) => path.join(root, '.factory', 'ledger.jsonl');

function rawLedger(root) {
  try {
    return fs.readFileSync(ledgerPath(root), 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return '';
    throw e;
  }
}

/** The latest line of each run (first-seen order). Lines that do not parse, or have no run, are counted in `torn`. */
export function readLedger(root) {
  const byRun = new Map();
  let torn = 0;
  for (const text of rawLedger(root).split('\n')) {
    if (!text.trim()) continue;
    let line = null;
    try { line = JSON.parse(text); } catch { /* torn */ }
    if (typeof line?.run === 'string') byRun.set(line.run, line);
    else torn++;
  }
  return { lines: [...byRun.values()], torn };
}

function append(root, line) {
  const text = rawLedger(root);
  fs.mkdirSync(path.dirname(ledgerPath(root)), { recursive: true });
  fs.appendFileSync(ledgerPath(root), `${text && !text.endsWith('\n') ? '\n' : ''}${JSON.stringify(line)}\n`);
}

const usdMap = (groups) => Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.usd]));

/**
 * Appends a line for each settled run that has none, or whose status or stored summary moved on.
 * Reads stored summaries only; the one transcript read is the snapshot taken when a run first becomes settled.
 * Per-run problems are collected in `errors`; an unreadable ledger file throws.
 */
export function settleLedger(root, { backfill = false, claudeDir } = {}) {
  const out = { appended: [], skipped: [], errors: [] };
  const latest = new Map(readLedger(root).lines.map((l) => [l.run, l]));
  const refresh = (id) => refreshCost(root, id, { waitMs: 0, claudeDir });
  for (const run of listRuns(root).filter((r) => SETTLED.includes(r.status))) {
    try {
      const skip = (reason) => out.skipped.push({ run: run.id, reason });
      let refreshed = false;
      let summary = readSummary(root, run.id);
      if (!summary && backfill) {
        refresh(run.id);
        refreshed = true;
        summary = readSummary(root, run.id);
      }
      if (!summary) { skip('no_cost_data'); continue; }
      const old = latest.get(run.id);
      const moved = !old || old.status !== run.status;
      if (!moved && !(summary.generated > old.summary_generated)) { skip('current'); continue; }
      if (moved && !refreshed) {
        refresh(run.id);
        summary = readSummary(root, run.id) ?? summary;
      }
      const cur = readLedger(root).lines.find((l) => l.run === run.id);
      if (cur?.status === run.status && cur.summary_generated === summary.generated) { skip('current'); continue; }
      append(root, {
        run: run.id, task: String(run.task ?? '').slice(0, 120), status: run.status, created: run.created, settled: now(),
        as_of: summary.as_of, coverage: summary.coverage, messages: summary.messages, usd: summary.usd, unpriced: summary.unpriced,
        tokens: summary.tokens, models: summary.models, by_stage: usdMap(summary.by_stage), by_agent: usdMap(summary.by_agent),
        summary_generated: summary.generated,
      });
      out.appended.push(run.id);
    } catch (e) {
      out.errors.push({ run: run.id, message: e.message });
    }
  }
  return out;
}

/** One row per ledger run plus one per unsettled run with a stored summary, newest first. Reads stored files only. */
export function reportData(root, { since = null, reprice = false } = {}) {
  let cfg = {};
  const extra = [];
  try { cfg = loadConfig(root); } catch (e) { extra.push(`config could not be loaded: ${String(e.message).split('\n')[0]}`); }
  const { table, problems } = priceTable(cfg);
  problems.push(...extra);

  const live = new Map();
  for (const run of listRuns(root).filter((r) => !SETTLED.includes(r.status))) {
    let s = null;
    try { s = readSummary(root, run.id); } catch { /* a corrupt summary leaves the run out */ }
    if (s) live.set(run.id, { run: run.id, task: run.task ?? '', status: run.status, settled: false, created: run.created, coverage: s.coverage, messages: s.messages, usd: s.usd, unpriced: s.unpriced, as_of: s.as_of, tokens: s.tokens, models: s.models });
  }
  let rows = [...readLedger(root).lines.filter((l) => !live.has(l.run)).map((l) => ({ ...l, settled: true })), ...live.values()];
  const from = since === null ? null : Date.parse(since);
  if (from !== null) rows = rows.filter((r) => Date.parse(r.created) >= from);
  rows.sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  if (reprice) rows = repriceRows(rows, table).rows;

  const priced = rows.filter((r) => r.usd !== null);
  const assumed = new Set();
  for (const r of rows) for (const b of r.models || []) { const hit = lookup(table, b.model); if (hit?.entry.cache_read_assumed) assumed.add(`${hit.id}.cache_read`); }
  const tokens = Object.fromEntries(KINDS.map((k) => [k, rows.reduce((n, r) => n + (r.tokens?.[k] || 0), 0)]));
  const keys = ['run', 'task', 'status', 'settled', 'created', 'coverage', 'messages', 'usd', 'unpriced', 'as_of'];
  return {
    as_of: table.as_of,
    repriced: reprice,
    since,
    runs: rows.map((r) => ({ ...Object.fromEntries(keys.map((k) => [k, r[k]])), task: typeof r.task === 'string' ? r.task : '' })),
    totals: {
      runs: rows.length,
      settled: rows.filter((r) => r.settled).length,
      unsettled: rows.filter((r) => !r.settled).length,
      messages: rows.reduce((n, r) => n + (r.messages || 0), 0),
      usd: r6(priced.reduce((n, r) => n + r.usd, 0)),
      tokens,
      runs_without_cost: rows.length - priced.length,
    },
    unpriced: [...new Set(rows.flatMap((r) => r.unpriced || []))].sort(),
    assumed: [...assumed].sort(),
    problems,
  };
}
