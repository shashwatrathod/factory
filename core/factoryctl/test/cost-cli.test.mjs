import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ledgerPath, readLedger, settleLedger } from '../lib/ledger.mjs';
import { costDir, readSummary, refreshCost } from '../lib/cost.mjs';
import { setup, addRun, patchRun, hook, msg, at, toText, transcript,costPath, runPath, fxBasic, fxFastLong } from './cost-fixtures.mjs';

const BIN = fileURLToPath(new URL('../bin/factoryctl.mjs', import.meta.url));
const S = 'claude-sonnet-5-5';

/** Runs factoryctl as a child process in the fixture repo, with its own Claude config dir. */
function cli(fx, ...args) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: fx.root, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: fx.claudeDir }, timeout: 60000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const json = (res) => JSON.parse(res.out);
const read = (file) => fs.readFileSync(file, 'utf8');
const setCurrent = (fx, id) => fs.writeFileSync(path.join(fx.root, '.factory', 'current'), `${id}\n`);
const stages = () => ['triage', 'spec'].map((id) => ({ id, status: id === 'triage' ? 'running' : 'pending', iterations: 1, red: 0, verdict: null }));
const snap = (fx, id) => ['records.jsonl', 'summary.json', 'state.json'].map((n) => [read(costPath(fx.root, id, n)), fs.statSync(costPath(fx.root, id, n)).mtimeMs]);

/** A run created on `day` with one sonnet message (USD 0.003) in its own session. */
function simpleRun(fx, id, day, status = 'done') {
  const created = `${day}T10:00:00.000Z`;
  addRun(fx.root, { id, created, status, task: `task of ${id}`, events: [hook(`${day}T10:02:00.000Z`, 'Stop', `s-${id}`)] });
  transcript(fx.claudeDir, `-proj/s-${id}.jsonl`, [msg(`m-${id}`, `${day}T10:01:00.000Z`, S, [1000, 100])]);
}
const refreshAll = (fx, ...ids) => ids.forEach((id) => refreshCost(fx.root, id, { claudeDir: fx.claudeDir }));

test('B-44 cost and ledger failures never change exit code or stdout', (t) => {
  const build = () => {
    const fx = fxBasic(t);
    patchRun(fx.root, fx.id, { stages: stages() });
    setCurrent(fx, fx.id);
    simpleRun(fx, 'run-fin', '2026-11-01');
    refreshAll(fx, 'run-fin');
    return fx;
  };
  const good = build();
  const bad = build();
  fs.writeFileSync(costDir(bad.root, bad.id), 'not a directory');
  fs.mkdirSync(ledgerPath(bad.root));
  const expected = {
    status: /warning: ledger step failed/,
    'run sync': /warning: ledger step failed/,
    'check-stop': /warning: ledger step failed[^]*warning: cost refresh failed:/,
    'run next': /warning: cost refresh failed:/,
    'run stage end triage': /warning: cost refresh failed:/,
  };
  for (const [cmd, warning] of Object.entries(expected)) {
    const a = cli(good, ...cmd.split(' '));
    const b = cli(bad, ...cmd.split(' '));
    assert.equal(a.err, '', `${cmd}: no warning when nothing fails`);
    assert.match(b.err, warning, cmd);
    assert.equal(b.code, a.code, cmd);
    assert.equal(b.out.replaceAll(bad.root, '<root>'), a.out.replaceAll(good.root, '<root>'), cmd);
  }
  assert.equal(readLedger(good.root).lines[0].run, 'run-fin');
});

test('B-45 factoryctl cost output and json', (t) => {
  const fx = fxBasic(t);
  const res = cli(fx, 'cost', '--run', fx.id);
  assert.equal(res.code, 0, res.err);
  const lines = res.out.split('\n');
  assert.equal(lines[0], 'run run-basic (running)');
  assert.equal(lines[1], 'coverage: full  transcripts: 3  messages: 6  malformed lines skipped: 1');
  assert.equal(lines[2], 'tokens: input 7600, output 1170, cache read 35000, cache write 5m 3000, cache write 1h 4000');
  assert.equal(lines[3], 'cost: $0.0550  (prices as of 2026-12-22)');
  for (const want of ['by stage:', '  triage  2 messages  $0.0216', '  spec  2 messages  $0.0289', '  unattributed  2 messages  $0.0045', 'by agent:', '  orchestrator  4 messages  $0.0350', 'by model:', '  claude-haiku-5-5  1 messages  $0.0006',
    'assumed: claude-haiku-5-5 cache_read rate is assumed (0.1x input)', 'refresh: updated']) assert.ok(lines.includes(want), `${want}\n${res.out}`);
  assert.ok(!res.out.includes('problems:'));
  assert.ok(!res.out.includes('unpriced:'));
  assert.match(cli(fx, 'cost', '--run', fx.id).out, /refresh: unchanged\n$/);
  const j = json(cli(fx, 'cost', '--json', '--run', fx.id));
  assert.equal(j.refresh, 'unchanged');
  assert.equal(j.usd, 0.05496);
  assert.deepEqual(j.assumed, ['claude-haiku-5-5.cache_read']);
  assert.deepEqual({ ...j, refresh: undefined }, { ...readSummary(fx.root, fx.id), refresh: undefined });

  const bad = fxBasic(t, { yaml: 'pricing:\n  models:\n    claude-sonnet-5-5: { input: "x" }\n' });
  const b = cli(bad, 'cost', '--run', bad.id);
  assert.equal(b.code, 0, b.err);
  assert.match(b.out, /unpriced: claude-sonnet-5-5  \(tokens counted, cost not in the total\)/);
  assert.match(b.out, /problems:\n {2}- pricing\.models\.claude-sonnet-5-5\.input: must be a non-negative number \(got "x"\)/);
});

test('B-46 cost defaults to the current run', (t) => {
  const fx = fxBasic(t);
  simpleRun(fx, 'run-two', '2026-12-02', 'running');
  setCurrent(fx, fx.id);
  assert.match(cli(fx, 'cost').out, /^run run-basic \(running\)/);
  assert.ok(fs.existsSync(costPath(fx.root, fx.id, 'summary.json')));
  assert.ok(!fs.existsSync(runPath(fx.root, 'run-two', 'cost')));
  assert.match(cli(fx, 'cost', '--run', 'run-two').out, /^run run-two \(running\)/);
  assert.ok(fs.existsSync(costPath(fx.root, 'run-two', 'summary.json')));
});

test('B-47 cost with no run or a wrong run', (t) => {
  const fx = fxBasic(t);
  for (const [args, message] of [[['cost'], 'no current run; pass --run <id>'], [['cost', '--run', 'nope'], 'run not found: nope'], [['cost', '--run', 'a b'], 'bad run id: a b']]) {
    const res = cli(fx, ...args);
    assert.equal(res.code, 1, args.join(' '));
    assert.equal(res.err.trim(), message);
    assert.equal(res.out, '');
  }
  assert.ok(!fs.existsSync(runPath(fx.root, fx.id, 'cost')));
});

test('B-48 cost keeps a stored summary, force replaces', (t) => {
  const fx = fxBasic(t);
  cli(fx, 'cost', '--run', fx.id);
  fs.rmSync(fx.main);
  const before = snap(fx, fx.id);
  const kept = cli(fx, 'cost', '--run', fx.id);
  assert.equal(kept.code, 0, kept.err);
  assert.match(kept.out, /kept the stored summary:/);
  assert.ok(kept.out.split('\n').includes('kept the stored summary: a transcript file is no longer there; run cost --force to replace it'), kept.out);
  assert.match(kept.out, /refresh: kept/);
  assert.match(kept.out, /messages: 6/);
  assert.deepEqual(snap(fx, fx.id), before);

  // a main transcript replaced by a shorter file: the rebuild is refused as a downgrade
  const sh = fxBasic(t);
  cli(sh, 'cost', '--run', sh.id);
  fs.writeFileSync(sh.main, toText([msg('x', at('10:00:03'), S, [1, 1])]));
  const shBefore = snap(sh, sh.id);
  const refused = cli(sh, 'cost', '--run', sh.id);
  assert.equal(refused.code, 0, refused.err);
  assert.ok(refused.out.split('\n').includes('kept the stored summary: the new scan found fewer messages or transcripts than the stored one; run cost --force to replace it'), refused.out);
  assert.match(refused.out, /refresh: kept/);
  assert.match(refused.out, /messages: 6/);
  assert.deepEqual(snap(sh, sh.id), shBefore);
  assert.equal(cli(sh, 'cost', '--run', sh.id, '--force').code, 0);
  assert.equal(readSummary(sh.root, sh.id).messages, 3);

  const forced = cli(fx, 'cost', '--run', fx.id, '--force');
  assert.equal(forced.code, 0, forced.err);
  assert.equal(readSummary(fx.root, fx.id).coverage, 'partial');
  assert.equal(json(cli(fx, 'cost', '--json', '--run', fx.id)).refresh, 'unchanged');
});

test('B-49 cost while another process holds the lock', (t) => {
  const fx = fxBasic(t);
  fs.mkdirSync(costDir(fx.root, fx.id), { recursive: true });
  const lock = costPath(fx.root, fx.id, 'refresh.lock');
  fs.writeFileSync(lock, '{"pid":1,"token":"x"}');
  const started = Date.now();
  const res = cli(fx, 'cost', '--run', fx.id);
  assert.ok(Date.now() - started >= 2800);
  assert.equal(res.code, 1);
  assert.equal(res.err.trim(), `cost refresh for run ${fx.id} is busy (another process holds cost/refresh.lock); try again`);
  assert.equal(res.out, '');
  assert.deepEqual(fs.readdirSync(costDir(fx.root, fx.id)), ['refresh.lock']);
});

/** Three runs in one repo: done, blocked (both settled into the ledger) and running (with a stored summary). */
function threeRuns(t) {
  const fx = setup(t);
  simpleRun(fx, 'r-done', '2026-11-01', 'done');
  simpleRun(fx, 'r-block', '2026-11-02', 'blocked');
  simpleRun(fx, 'r-live', '2026-11-03', 'running');
  refreshAll(fx, 'r-done', 'r-block', 'r-live');
  settleLedger(fx.root, { claudeDir: fx.claudeDir });
  return fx;
}

test('B-50 factoryctl report text and json', (t) => {
  const fx = threeRuns(t);
  const res = cli(fx, 'report');
  assert.equal(res.code, 0, res.err);
  const lines = res.out.trimEnd().split('\n');
  assert.equal(lines[0], 'cost report (prices as of 2026-12-22)');
  assert.deepEqual(lines.slice(1, 4), [
    'r-live  running  full  1 messages  $0.0030  task of r-live',
    'r-block  blocked  full  1 messages  $0.0030  task of r-block',
    'r-done  done  full  1 messages  $0.0030  task of r-done',
  ]);
  assert.equal(lines[4], 'total: 3 runs (2 settled, 1 unsettled), $0.0090, 0 without cost data');
  const j = json(cli(fx, 'report', '--json'));
  assert.deepEqual(Object.keys(j), ['as_of', 'repriced', 'since', 'runs', 'totals', 'unpriced', 'assumed', 'problems']);
  assert.equal(j.totals.runs, 3);
  assert.ok(Math.abs(j.totals.usd - j.runs.reduce((n, r) => n + r.usd, 0)) < 1e-9);
  assert.equal(j.totals.usd, 0.009);
  assert.deepEqual(j.runs.map((r) => r.settled), [false, true, true]);
  assert.equal(j.repriced, false);
  assert.equal(j.since, null);
});

test('B-51 report --since', (t) => {
  const fx = setup(t);
  simpleRun(fx, 'r-old', '2026-10-30');
  simpleRun(fx, 'r-edge', '2026-11-03');
  simpleRun(fx, 'r-new', '2026-11-05');
  fs.writeFileSync(runPath(fx.root, 'r-edge', 'run.json'), JSON.stringify({ ...JSON.parse(read(runPath(fx.root, 'r-edge', 'run.json'))), created: '2026-11-03T00:00:00.000Z' }));
  refreshAll(fx, 'r-old', 'r-edge', 'r-new');
  const j = json(cli(fx, 'report', '--json', '--since', '2026-11-03'));
  assert.deepEqual(j.runs.map((r) => r.run), ['r-new', 'r-edge']);
  assert.equal(j.since, '2026-11-03');
  assert.equal(j.totals.runs, 2);
  assert.equal(j.totals.usd, 0.006);
});

test('B-52 report --since with a bad date', (t) => {
  const fx = setup(t);
  simpleRun(fx, 'r-done', '2026-11-01');
  for (const args of [['report', '--since', 'banana'], ['report', '--since']]) {
    const res = cli(fx, ...args);
    assert.equal(res.code, 1, args.join(' '));
    assert.equal(res.err.trim(), '--since must be a date such as 2026-11-03');
    assert.equal(res.out, '');
  }
  assert.ok(!fs.existsSync(ledgerPath(fx.root)));
  assert.ok(!fs.existsSync(runPath(fx.root, 'r-done', 'cost')));
});

test('B-53 report --reprice recomputes, the default stays frozen', (t) => {
  const fx = fxFastLong(t);
  patchRun(fx.root, fx.id, { status: 'done' });
  refreshAll(fx, fx.id);
  settleLedger(fx.root, { claudeDir: fx.claudeDir });
  // the line was frozen on an earlier price date than today's table
  fs.writeFileSync(ledgerPath(fx.root), read(ledgerPath(fx.root)).replace('"as_of":"2026-12-22"', '"as_of":"2026-10-01"'));
  const yaml = path.join(fx.root, '.factory', 'factory.yaml');
  fs.appendFileSync(yaml, 'pricing:\n  models:\n    claude-opus-5-5: { input: 10 }\n');
  const ledger = read(ledgerPath(fx.root));
  assert.ok(ledger.includes('"as_of":"2026-10-01"'));
  const frozen = json(cli(fx, 'report', '--json'));
  assert.equal(frozen.repriced, false);
  assert.equal(frozen.runs[0].usd, 0.2318);
  assert.equal(frozen.runs[0].as_of, '2026-10-01');
  const re = json(cli(fx, 'report', '--json', '--reprice'));
  assert.equal(re.repriced, true);
  assert.ok(!('repriced' in re.runs[0]));
  assert.deepEqual(Object.keys(re.runs[0]), ['run', 'task', 'status', 'settled', 'created', 'coverage', 'messages', 'usd', 'unpriced', 'as_of']);
  assert.equal(re.runs[0].usd, 0.4958); // opus: 0.2304 doubled for fast, haiku long bucket: 0.035
  assert.equal(re.runs[0].as_of, '2026-12-22');
  assert.equal(re.totals.usd, 0.4958);
  assert.match(cli(fx, 'report', '--reprice').out, /^cost report \(prices as of 2026-12-22, repriced\)/);
  assert.equal(read(ledgerPath(fx.root)), ledger);
});

test('report --reprice prices a frozen unpriced 5-6 line', (t) => {
  const fx = setup(t, 'pricing:\n  models:\n    claude-sonnet-5-6: { input: "x" }\n');
  addRun(fx.root, { id: 'r-56', status: 'done', events: [hook(at('10:05:00'), 'Stop', 'S1')] });
  transcript(fx.claudeDir, '-proj/S1.jsonl', [msg('m', at('10:00:10'), 'claude-sonnet-5-6', [1000, 100])]);
  refreshAll(fx, 'r-56');
  settleLedger(fx.root, { claudeDir: fx.claudeDir });
  fs.writeFileSync(path.join(fx.root, '.factory', 'factory.yaml'), 'execution: { mode: host }\n');
  const ledger = read(ledgerPath(fx.root));
  const frozen = json(cli(fx, 'report', '--json'));
  assert.equal(frozen.runs[0].usd, null);
  assert.deepEqual(frozen.runs[0].unpriced, ['claude-sonnet-5-6']);
  const re = json(cli(fx, 'report', '--json', '--reprice'));
  assert.equal(re.runs[0].usd, 0.003);
  assert.deepEqual(re.runs[0].unpriced, []);
  assert.equal(re.runs[0].as_of, '2026-12-22');
  assert.equal(read(ledgerPath(fx.root)), ledger);
});

test('B-50 report tolerates a ledger line without a task', (t) => {
  const fx = threeRuns(t);
  const lines = read(ledgerPath(fx.root)).trimEnd().split('\n').map((l) => JSON.parse(l));
  delete lines[0].task;
  lines[1].task = 7;
  fs.writeFileSync(ledgerPath(fx.root), lines.map((l) => JSON.stringify(l) + '\n').join(''));
  const text = cli(fx, 'report');
  assert.equal(text.code, 0, text.err);
  assert.match(text.out, /total: 3 runs/);
  const j = json(cli(fx, 'report', '--json'));
  assert.equal(j.totals.runs, 3);
  assert.ok(j.runs.every((r) => typeof r.task === 'string'));
});

test('B-54 report with nothing recorded', (t) => {
  const fx = setup(t);
  const text = cli(fx, 'report');
  assert.equal(text.code, 0, text.err);
  assert.match(text.out, /^cost report \(prices as of 2026-12-22\)\nno runs recorded yet\n$/);
  const j = json(cli(fx, 'report', '--json'));
  assert.deepEqual(j.runs, []);
  assert.equal(j.totals.runs, 0);
  assert.equal(j.totals.usd, 0);
});

test('B-55 report backfills, other commands do not', (t) => {
  const fx = setup(t);
  simpleRun(fx, 'r-old', '2026-11-01');
  addRun(fx.root, { id: 'r-agy', created: '2026-11-02T10:00:00.000Z', status: 'done', events: [hook('2026-11-02T10:01:00.000Z', 'PreToolUse', 'agy-conv')] });
  assert.equal(cli(fx, 'status').code, 0);
  assert.ok(!fs.existsSync(runPath(fx.root, 'r-old', 'cost')));
  assert.ok(!fs.existsSync(ledgerPath(fx.root)));
  const res = cli(fx, 'report');
  assert.equal(res.code, 0, res.err);
  assert.ok(fs.existsSync(costPath(fx.root, 'r-old', 'summary.json')));
  const lines = Object.fromEntries(readLedger(fx.root).lines.map((l) => [l.run, l]));
  assert.equal(lines['r-old'].usd, 0.003);
  assert.equal(lines['r-agy'].coverage, 'none');
  assert.match(res.out, /r-agy {2}done {2}none {2}0 messages {2}\$n\/a/);
});

test('B-56 early snapshot after check-stop, run next and run stage end', (t) => {
  const fx = fxBasic(t);
  patchRun(fx.root, fx.id, { stages: stages() });
  setCurrent(fx, fx.id);
  const clear = () => fs.rmSync(runPath(fx.root, fx.id, 'cost'), { recursive: true, force: true });
  const done = () => readSummary(fx.root, fx.id)?.messages;

  const stop = cli(fx, 'check-stop');
  assert.deepEqual([stop.code, stop.out, stop.err], [0, 'ok\n', '']);
  assert.equal(done(), 6);
  clear();
  const next = cli(fx, 'run', 'next');
  assert.equal(next.code, 0, next.err);
  assert.equal(json(next).stage, 'triage');
  assert.equal(done(), 6);
  clear();
  const end = cli(fx, 'run', 'stage', 'end', 'triage');
  assert.equal(end.code, 0, end.err);
  assert.deepEqual(json(end), { status: 'running', stage: 'ok' });
  assert.equal(done(), 6);
  clear();
  const refused = cli(fx, 'run', 'stage', 'end', 'spec');
  assert.equal(refused.code, 2);
  assert.match(refused.err, /cannot mark spec ok/);
  assert.ok(!fs.existsSync(runPath(fx.root, fx.id, 'cost')));
  // no run: check-stop prints the same and writes nothing
  const none = setup(t);
  assert.deepEqual([cli(none, 'check-stop').out, cli(none, 'check-stop').err], ['ok\n', '']);
});

test('B-57 run new settles before it refuses', (t) => {
  const fx = fxBasic(t, { yaml: 'limits:\n  review_queue_max: 1\n' });
  patchRun(fx.root, fx.id, { status: 'done' });
  refreshAll(fx, fx.id);
  addRun(fx.root, { id: 'r-pr', created: '2026-12-02T10:00:00.000Z', status: 'pr_open', extra: { pr: '12' } });
  const res = cli(fx, 'run', 'new', '--task', 'x');
  assert.equal(res.code, 2);
  assert.match(res.err, /^STOP: review_queue_full/);
  assert.equal(res.out, '');
  assert.deepEqual(readLedger(fx.root).lines.map((l) => l.run), [fx.id]);
});

test('B-58 help lists the commands and status is unchanged', (t) => {
  const fx = fxBasic(t);
  simpleRun(fx, 'r-done', '2026-11-01');
  refreshAll(fx, 'r-done');
  const help = cli(fx, 'help').out;
  assert.ok(help.includes('cost [--run <id>] [--json] [--force]'));
  assert.ok(help.includes('report [--json] [--since <date>] [--reprice]'));
  const status = cli(fx, 'status');
  assert.equal(status.out, 'NEEDS YOU\n  nothing\n\nREVIEW QUEUE 0/3\n\nRUNNING\n  run-basic  a task\n');
  assert.equal(status.err, '');
  assert.equal(readLedger(fx.root).lines.length, 1);
});
