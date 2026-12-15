import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ledgerPath, readLedger, settleLedger, reportData } from '../lib/ledger.mjs';
import { readSummary, refreshCost } from '../lib/cost.mjs';
import * as runs from '../lib/run.mjs';
import { at, hook, appendEvents, patchRun, costPath, runPath, fxBasic, fxNoTranscripts } from './cost-fixtures.mjs';

const refresh = (fx, opts = {}) => refreshCost(fx.root, fx.id, { claudeDir: fx.claudeDir, ...opts });
const settle = (fx, opts = {}) => settleLedger(fx.root, { claudeDir: fx.claudeDir, ...opts });
const rawLines = (fx) => fs.readFileSync(ledgerPath(fx.root), 'utf8').split('\n').filter(Boolean);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** fx-basic refreshed once and marked with `status`. */
function settledBasic(t, status = 'done') {
  const fx = fxBasic(t);
  refresh(fx);
  patchRun(fx.root, fx.id, { status });
  return fx;
}

test('B-37 done run appends a frozen ledger line', (t) => {
  const fx = settledBasic(t);
  const res = settle(fx);
  assert.deepEqual(res.appended, [fx.id]);
  assert.deepEqual(res.errors, []);
  const lines = rawLines(fx);
  assert.equal(lines.length, 1);
  const line = JSON.parse(lines[0]);
  assert.deepEqual(Object.keys(line), ['run', 'task', 'status', 'created', 'settled', 'as_of', 'coverage', 'messages', 'usd', 'unpriced', 'tokens', 'models', 'by_stage', 'by_agent', 'summary_generated']);
  const summary = readSummary(fx.root, fx.id);
  assert.equal(line.status, 'done');
  assert.equal(line.run, fx.id);
  assert.equal(line.usd, 0.05496);
  assert.equal(line.as_of, '2026-11-03');
  assert.equal(line.messages, 6);
  assert.deepEqual(line.tokens, { input: 7600, output: 1170, cache_read: 35000, cache_write_5m: 3000, cache_write_1h: 4000 });
  assert.deepEqual(line.models.map((m) => [m.model, m.speed, m.long, m.messages]), [
    ['claude-haiku-5-5', 'standard', false, 1],
    ['claude-opus-5-5', 'standard', false, 1],
    ['claude-sonnet-5-5', 'standard', false, 4],
  ]);
  assert.deepEqual(line.by_stage, { triage: 0.02156, spec: 0.0289, unattributed: 0.0045 });
  assert.deepEqual(line.by_agent, { 'factory:factory-specifier': 0.0194, 'factory:factory-triager': 0.00056, orchestrator: 0.035 });
  assert.equal(line.summary_generated, summary.generated);
  assert.ok(!Number.isNaN(Date.parse(line.settled)));
  fs.rmSync(runPath(fx.root, fx.id), { recursive: true });
  assert.equal(readLedger(fx.root).lines[0].usd, 0.05496);
});

test('B-38 blocked run settles', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  runs.blockRun(fx.root, runs.loadRun(fx.root, fx.id), 'max_iterations_exceeded');
  settle(fx);
  const [line] = readLedger(fx.root).lines;
  assert.equal(line.status, 'blocked');
  assert.equal(line.usd, 0.05496);
  const data = reportData(fx.root);
  assert.equal(data.totals.settled, 1);
  assert.equal(data.totals.usd, 0.05496);
});

test('B-39 latest line per run wins', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  runs.blockRun(fx.root, runs.loadRun(fx.root, fx.id), 'max_iterations_exceeded');
  settle(fx);
  const old = rawLines(fx)[0];
  // retried: the run goes on, its window grows, and it ends done
  patchRun(fx.root, fx.id, { status: 'running', reason: null });
  appendEvents(fx.root, fx.id, [hook(at('10:04:00'), 'Stop', 'S1')]);
  refresh(fx);
  patchRun(fx.root, fx.id, { status: 'done' });
  const res = settle(fx);
  assert.deepEqual(res.appended, [fx.id]);
  const lines = rawLines(fx);
  assert.equal(lines.length, 2);
  assert.equal(lines[0], old);
  assert.equal(JSON.parse(lines[1]).status, 'done');
  assert.equal(JSON.parse(lines[1]).messages, 7);
  const read = readLedger(fx.root);
  assert.equal(read.lines.length, 1);
  assert.equal(read.lines[0].status, 'done');
  assert.equal(reportData(fx.root).totals.runs, 1);
});

test('B-40 torn ledger lines are tolerated and repaired', (t) => {
  const fx = settledBasic(t);
  const good = JSON.stringify({ run: 'other', status: 'done', usd: 1 });
  fs.writeFileSync(ledgerPath(fx.root), `${good}\nnot json at all\n{"run":"cut","stat`);
  const before = readLedger(fx.root);
  assert.equal(before.lines.length, 1);
  assert.equal(before.torn, 2);
  assert.deepEqual(readLedger(fx.root.replace(/$/, '-missing')), { lines: [], torn: 0 });
  settle(fx);
  const text = fs.readFileSync(ledgerPath(fx.root), 'utf8');
  assert.ok(text.endsWith('\n'));
  assert.equal(text.split('\n').filter((l) => l.startsWith('{"run":"run-basic"')).length, 1);
  const after = readLedger(fx.root);
  assert.equal(after.torn, 2);
  assert.deepEqual(after.lines.map((l) => l.run), ['other', fx.id]);
});

test('B-41 no-transcript run gets coverage none and usd null', (t) => {
  const fx = fxNoTranscripts(t);
  patchRun(fx.root, fx.id, { status: 'done' });
  assert.deepEqual(settle(fx).skipped, [{ run: fx.id, reason: 'no_cost_data' }]);
  refresh(fx);
  settle(fx);
  const [line] = readLedger(fx.root).lines;
  assert.equal(line.coverage, 'none');
  assert.equal(line.usd, null);
  assert.equal(line.messages, 0);
  const data = reportData(fx.root);
  assert.equal(data.runs[0].usd, null);
  assert.equal(data.totals.runs_without_cost, 1);
  assert.equal(data.totals.usd, 0);
});

test('B-42 settle step is bounded', (t) => {
  const fx = settledBasic(t);
  settle(fx);
  // a refresh would now count the pending 10:03 message, so an unchanged summary proves there was none
  appendEvents(fx.root, fx.id, [hook(at('10:04:00'), 'Stop', 'S1')]);
  const stamp = () => ['summary.json', 'state.json', 'records.jsonl'].map((n) => [fs.readFileSync(costPath(fx.root, fx.id, n), 'utf8'), fs.statSync(costPath(fx.root, fx.id, n)).mtimeMs]);
  const cost = stamp();
  const ledger = fs.readFileSync(ledgerPath(fx.root), 'utf8');
  for (const f of [fx.main, fx.tri, fx.spec]) fs.chmodSync(f, 0o000);
  t.after(() => [fx.main, fx.tri, fx.spec].forEach((f) => { try { fs.chmodSync(f, 0o644); } catch { /* already removed */ } }));
  for (let i = 0; i < 2; i++) {
    const res = settle(fx);
    assert.deepEqual([res.appended, res.errors], [[], []]);
    assert.deepEqual(res.skipped, [{ run: fx.id, reason: 'current' }]);
  }
  assert.deepEqual(stamp(), cost);
  assert.equal(fs.readFileSync(ledgerPath(fx.root), 'utf8'), ledger);

  // a settled run with no cost/ is skipped without backfill and gets no cost/
  const old = fxNoTranscripts(t, 'run-old');
  patchRun(old.root, old.id, { status: 'done' });
  assert.deepEqual(settle(old).skipped, [{ run: 'run-old', reason: 'no_cost_data' }]);
  assert.equal(fs.existsSync(runPath(old.root, old.id, 'cost')), false);
  assert.equal(fs.existsSync(ledgerPath(old.root)), false);
  // with backfill it is read once
  assert.deepEqual(settle(old, { backfill: true }).appended, ['run-old']);
  assert.equal(readLedger(old.root).lines[0].coverage, 'none');
});

test('B-42 a summary newer than its line gets exactly one new line', (t) => {
  const fx = settledBasic(t);
  settle(fx);
  pause(5);
  appendEvents(fx.root, fx.id, [hook(at('10:04:00'), 'Stop', 'S1')]);
  refresh(fx);
  assert.deepEqual(settle(fx).appended, [fx.id]);
  assert.deepEqual(settle(fx).appended, []);
  assert.equal(rawLines(fx).length, 2);
  assert.equal(readLedger(fx.root).lines[0].messages, 7);
});

test('B-43 first settle refreshes once', (t) => {
  const fx = fxBasic(t);
  refresh(fx); // the early snapshot of a running run
  appendEvents(fx.root, fx.id, [hook(at('10:04:00'), 'Stop', 'S1')]);
  assert.equal(readSummary(fx.root, fx.id).messages, 6);
  patchRun(fx.root, fx.id, { status: 'done' });
  assert.deepEqual(settle(fx).appended, [fx.id]);
  assert.equal(readLedger(fx.root).lines[0].messages, 7);
  assert.deepEqual(settle(fx).appended, []);
  assert.equal(rawLines(fx).length, 1);
});

test('report rows: unsettled runs come from their summary, ledger rows stay frozen', (t) => {
  const fx = settledBasic(t);
  settle(fx);
  const data = reportData(fx.root);
  assert.deepEqual(Object.keys(data), ['as_of', 'repriced', 'since', 'runs', 'totals', 'unpriced', 'assumed', 'problems']);
  assert.deepEqual(data.assumed, ['claude-haiku-5-5.cache_read']);
  assert.deepEqual(Object.keys(data.runs[0]), ['run', 'task', 'status', 'settled', 'created', 'coverage', 'messages', 'usd', 'unpriced', 'as_of']);
  patchRun(fx.root, fx.id, { status: 'running' });
  const live = reportData(fx.root);
  assert.equal(live.runs[0].settled, false);
  assert.equal(live.totals.unsettled, 1);
  assert.equal(live.totals.usd, 0.05496);
});
