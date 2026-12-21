import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../lib/dashboard.mjs';
import { setup, tmp } from './cost-fixtures.mjs';
import { spawnSync } from 'node:child_process';
import { detail } from '../lib/dashboard.mjs';
import { cacheKeys } from '../lib/board.mjs';
import { readGate, requestGate } from '../lib/run.mjs';
import { ledgerPath } from '../lib/ledger.mjs';
import { addRun, appendEvents, costPath, ev, fxBasic, hook, patchRun, runPath } from './cost-fixtures.mjs';

const DASH = fileURLToPath(new URL('../dashboard/', import.meta.url));
const DIST = fileURLToPath(new URL('../../../dist/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const CLASSIC = ['index.html', 'app.js', 'markdown.js', 'styles.css'];

async function boot(t, root, token, opts) {
  const { server } = createServer(root, token, opts);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

/** Requests every dashboard file by name, without a token, and returns the names that were not served. */
async function walk(base, files) {
  const missing = [];
  for (const name of files) {
    const res = await fetch(`${base}/${name}`);
    if (res.status === 404) { missing.push(name); continue; }
    assert.equal(res.status, 200, name);
    assert.equal(res.headers.get('content-type'), `${TYPES[path.extname(name)]}; charset=utf-8`, name);
    assert.equal(Buffer.compare(Buffer.from(await res.arrayBuffer()), fs.readFileSync(path.join(DASH, name))), 0, name);
  }
  return missing;
}

test('board B-04 every dashboard file is served and copied to dist', async (t) => {
  const files = fs.readdirSync(DASH).filter((f) => TYPES[path.extname(f)]).sort();
  for (const name of [...CLASSIC, 'summary.js']) assert.ok(files.includes(name), `${name} exists`);

  const { root } = setup(t);
  const single = await boot(t, root, 'tok');
  assert.deepEqual(await walk(single, files), []);

  for (const target of ['claude', 'antigravity']) {
    for (const name of files) {
      assert.equal(Buffer.compare(fs.readFileSync(path.join(DIST, target, 'dashboard', name)), fs.readFileSync(path.join(DASH, name))), 0, `dist/${target}/dashboard/${name}`);
    }
  }

  for (const bad of ['board-model.mjs', 'x/board.js', '..%2Fapp.js', '%2e%2e%2fapp.js', 'nope.js']) {
    const res = await fetch(`${single}/${bad}`);
    assert.equal(res.status, 404, bad);
    assert.deepEqual(await res.json(), { error: 'not found' }, bad);
  }

  // Central mode: the four classic files are the only 404s.
  const home = tmp(t, 'home-');
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = home;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const central = await boot(t, null, 'tok', { central: true });
  assert.deepEqual((await walk(central, files)).sort(), [...CLASSIC].sort());
  for (const name of CLASSIC) assert.deepEqual(await (await fetch(`${central}/${name}`)).json(), { error: 'not found' }, name);
});

// ---- slice 2: board, run, economics and gate routes ---------------------------------------------

const NOW = new Date('2026-12-15T12:00:00.000Z');
const BIN = fileURLToPath(new URL('../bin/factoryctl.mjs', import.meta.url));
const api = async (base, p, { token = 'tok', method = 'GET', body } = {}) => {
  const res = await fetch(`${base}${p}`, { method, headers: token ? { 'x-factory-token': token } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json(), headers: res.headers };
};
const st = (id, status = 'pending', extra = {}) => ({ id, status, iterations: 0, red: 0, verdict: null, ...extra });
const withGates = (root, id) => fs.mkdirSync(runPath(root, id, 'gates'), { recursive: true });
const writeIn = (root, id, rel, text) => {
  const f = runPath(root, id, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const cardOf = (board, id) => board.cards.find((c) => c.id === id);
const ZERO = { input: 1, output: 1, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0 };
const row = (run, usd, created, coverage = 'full') => ({ run, task: 't', status: 'done', created, settled: created, as_of: '2026-11-03', coverage, messages: 1, usd, unpriced: [], tokens: ZERO, models: [], by_stage: {}, by_agent: {}, summary_generated: 'g' });
const writeLedger = (root, rows) => fs.writeFileSync(ledgerPath(root), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
const summaryOf = (over = {}) => ({ version: 1, usd: 0.5, coverage: 'full', as_of: '2026-11-03', generated: 'g1', messages: 6, unpriced: [], tokens: ZERO, models: [], by_stage: {}, by_agent: {}, by_model: {}, ...over });
const writeSummary = (root, id, over) => {
  fs.mkdirSync(costPath(root, id, ''), { recursive: true });
  fs.writeFileSync(costPath(root, id, 'summary.json'), JSON.stringify(summaryOf(over)));
};

test('board B-06 placement, state, needs, Done cap, cache freshness', async (t) => {
  const { root } = setup(t);
  const day = (n) => `2026-11-${String(n).padStart(2, '0')}T10:00:00.000Z`;
  const mk = (id, status, stages, extra = {}, n = 5) => addRun(root, { id, status, created: day(n), stages, extra });
  mk('r-new', 'running', [st('triage'), st('architect')]);
  mk('r-arch', 'running', [st('triage', 'ok'), st('architect', 'running')]);
  mk('r-gated', 'awaiting_human', [st('triage', 'ok'), st('spec', 'gated')]);
  withGates(root, 'r-gated');
  requestGate(root, { id: 'r-gated' }, 'spec');
  mk('r-park', 'awaiting_human', [st('triage', 'ok'), st('spec', 'pending')]);
  mk('r-pr-url', 'pr_open', [st('implement', 'ok'), st('pr', 'ok')], { pr: 'https://github.com/o/r/pull/9', branch: 'factory/a' });
  mk('r-pr-dev', 'pr_open', [st('implement', 'ok'), st('pr', 'ok')], { pr: 'local:factory/x', branch: 'factory/x', base_branch: 'dev' });
  mk('r-pr-main', 'pr_open', [st('pr', 'ok')], { pr: 'local:b', branch: 'b' });
  mk('r-pr-bare', 'pr_open', [st('pr', 'ok')], { pr: 'javascript:alert(1)' });
  mk('r-blocked', 'blocked', [st('triage', 'ok'), st('implement', 'running')], { reason: 'max_iterations_exceeded at verify' });
  mk('r-failed', 'failed', [st('implement', 'ok'), st('verify', 'failed')], { reason: 'boom' });
  mk('r-all', 'running', [st('triage', 'ok'), st('spec', 'ok'), st('critique', 'skipped')]);
  mk('r-trig', 'running', [st('implement', 'ok'), st('pr', 'ok'), st('revise', 'pending', { trigger: 'changes_requested', triggered: true })]);
  appendEvents(root, 'r-trig', [ev('2026-12-01T11:00:00.000Z', 'stage.triggered', { stage: 'revise' }), ev('2026-12-01T12:00:00.000Z', 'stage.triggered', { stage: 'revise' })]);
  for (let n = 1; n <= 22; n++) mk(`d${String(n).padStart(2, '0')}`, 'done', [st('pr', 'ok')], { updated: `2026-11-${String(n).padStart(2, '0')}T11:00:00.000Z` }, n);

  const base = await boot(t, root, 'tok', { now: () => NOW });
  const { body: board } = await api(base, '/api/board');
  const at = (id) => cardOf(board, id);
  const where = (id) => [at(id).column, at(id).state];
  assert.deepEqual(where('r-new'), ['triage', 'active']);
  assert.deepEqual(where('r-arch'), ['architect', 'active']);
  assert.deepEqual(where('r-gated'), ['spec', 'waiting']);
  assert.deepEqual(where('r-park'), ['spec', 'waiting']);
  assert.deepEqual(where('r-pr-url'), ['pr', 'pr']);
  assert.deepEqual(where('r-blocked'), ['implement', 'blocked']);
  assert.deepEqual(where('r-failed'), ['verify', 'failed']);
  assert.deepEqual(where('r-all'), ['spec', 'active'], 'the last stage that is not skipped');
  assert.deepEqual(where('r-trig'), ['implement', 'active'], 'revise sits in Implement');
  assert.equal(at('r-trig').revision, 2);
  assert.equal(at('r-new').revision, null);
  assert.deepEqual(where('d22'), ['done', 'done']);

  assert.deepEqual(at('r-gated').needs, { kind: 'gate', gate: 'spec', artifact: 'spec/SPEC.md' });
  assert.equal(at('r-park').needs, null, 'waiting with no pending gate');
  assert.equal(at('r-arch').needs, null);
  assert.equal(at('d22').needs, null);
  assert.deepEqual(at('r-pr-url').needs, { kind: 'pr', url: 'https://github.com/o/r/pull/9', command: null });
  assert.deepEqual(at('r-pr-dev').needs, { kind: 'pr', url: null, command: 'git diff dev...factory/x' });
  assert.deepEqual(at('r-pr-main').needs, { kind: 'pr', url: null, command: 'git diff main...b' });
  assert.deepEqual(at('r-pr-bare').needs, { kind: 'pr', url: null, command: null }, 'only https links are urls');
  assert.deepEqual(at('r-blocked').needs, { kind: 'blocked', reason: 'max_iterations_exceeded at verify' });
  assert.deepEqual(at('r-failed').needs, { kind: 'blocked', reason: 'boom' });

  const done = board.cards.filter((c) => c.status === 'done').map((c) => c.id).sort();
  assert.equal(done.length, 20);
  assert.equal(board.hidden_done, 2);
  assert.deepEqual([done[0], done.at(-1)], ['d03', 'd22'], 'the newest 20 are shown');
  assert.equal(board.columns.find((c) => c.id === 'done').count, 20);
  assert.equal(board.columns.find((c) => c.id === 'implement').count, 2);
  assert.equal(board.columns.at(-1).id, 'done');

  // A run that settles between two requests moves; a settled card follows its files.
  mk('flip', 'running', [st('triage', 'ok'), st('implement', 'running')]);
  assert.deepEqual((await api(base, '/api/board')).body.cards.find((c) => c.id === 'flip').column, 'implement');
  patchRun(root, 'flip', { status: 'done', updated: '2026-12-10T00:00:00.000Z' });
  const flipped = cardOf((await api(base, '/api/board')).body, 'flip');
  assert.deepEqual([flipped.column, flipped.state, flipped.live.text], ['done', 'done', null]);
  mk('fixed', 'done', [st('pr', 'ok')], { updated: '2026-12-10T00:00:00.000Z' });
  assert.equal(cardOf((await api(base, '/api/board')).body, 'fixed').title, 'a task');
  assert.ok(cacheKeys().includes(`${root}\0fixed`), 'a settled card is cached under the root');
  patchRun(root, 'fixed', { task: 'a different and longer task' });
  assert.equal(cardOf((await api(base, '/api/board')).body, 'fixed').title, 'a different and longer task');
  writeSummary(root, 'fixed', { usd: 1.25 });
  assert.equal(cardOf((await api(base, '/api/board')).body, 'fixed').cost.usd, 1.25, 'a new cost summary is not hidden by the cache');
});

test('board B-09 status line by stage order, no fallback', async (t) => {
  const { root } = setup(t);
  const sum = (first) => `## Summary\n- ${first}\n- second\n\n## Rest\nbody\n`;
  const cases = {
    none: [{}, null],
    old: [{ 'arch/decision.md': '# Decision\nno summary here\n' }, null],
    triage: [{ 'triage.json': JSON.stringify({ summary: ['**Small** fix to `one` file', 'two'] }) }, { text: 'Small fix to one file', from: 'triage.json' }],
    nofallback: [{ 'triage.json': JSON.stringify({ summary: ['from triage'] }), 'arch/ARCHITECTURE.md': '# Architecture\nno summary\n' }, null],
    order: [{ 'spec/SPEC.md': sum('from spec'), 'arch/decision.md': sum('from decision') }, { text: 'from spec', from: 'spec/SPEC.md' }],
    verify: [{ 'spec/SPEC.md': sum('from spec'), 'verify.json': JSON.stringify({ verdict: 'ACCEPT', findings: '- verified fine\n- more\n\nbody' }) }, { text: 'verified fine', from: 'verify.json' }],
    critique: [{ 'verify.json': JSON.stringify({ findings: '- v' }), 'critique.json': JSON.stringify({ findings: '- critic says so' }) }, { text: 'critic says so', from: 'critique.json' }],
    pr: [{ 'verify.json': JSON.stringify({ findings: '- v' }), 'pr-body.md': sum('from the pr body') }, { text: 'from the pr body', from: 'pr-body.md' }],
    badjson: [{ 'verify.json': '{ nope' }, null],
    nofindings: [{ 'spec/SPEC.md': sum('from spec'), 'verify.json': JSON.stringify({ findings: 'plain prose without bullets' }) }, null],
  };
  for (const [id, [files]] of Object.entries(cases)) {
    addRun(root, { id });
    for (const [rel, text] of Object.entries(files)) writeIn(root, id, rel, text);
  }
  fs.utimesSync(runPath(root, 'order', 'arch/decision.md'), new Date('2030-01-01'), new Date('2030-01-01'));
  addRun(root, { id: 'long' });
  writeIn(root, 'long', 'spec/SPEC.md', sum('x'.repeat(300)));

  const base = await boot(t, root, 'tok', { now: () => NOW });
  const { body: board } = await api(base, '/api/board');
  for (const [id, [, expected]] of Object.entries(cases)) assert.deepEqual(cardOf(board, id).status_line, expected, id);
  const long = cardOf(board, 'long').status_line;
  assert.equal(long.text.length, 140);
  assert.ok(long.text.endsWith('…'));
});

test('board B-10 /api/board shape and token', async (t) => {
  const { root } = setup(t);
  addRun(root, { id: 'a', task: `${'x'.repeat(70)}\nsecond line`, extra: { issue: 7 }, stages: [st('triage', 'running')] });
  addRun(root, { id: 'b', created: '2026-12-02T10:00:00.000Z', stages: [st('triage', 'running')] });
  writeSummary(root, 'a', { usd: 0.5, coverage: 'partial' });
  writeLedger(root, [row('old1', 1.5, '2026-11-01T10:00:00.000Z'), row('old2', 0.25, '2026-11-02T10:00:00.000Z')]);

  const base = await boot(t, root, 'tok', { now: () => NOW });
  const res = await api(base, '/api/board');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const board = res.body;
  assert.deepEqual(Object.keys(board).sort(), ['cards', 'columns', 'error', 'hidden_done', 'ledger', 'poller', 'repo', 'review_queue_max', 'server_now', 'unreadable']);
  assert.equal(board.repo, path.basename(root));
  assert.equal(board.error, null);
  assert.equal(board.server_now, NOW.toISOString());
  assert.equal(board.review_queue_max, 3);
  assert.deepEqual(board.unreadable, []);
  assert.deepEqual(board.poller, { state: 'idle', last_tick: null, current: null });
  const runs = await api(base, '/api/runs');
  assert.deepEqual(board.ledger, runs.body.ledger);
  assert.deepEqual(board.ledger, { runs: 2, usd: 1.75 });

  const keys = ['active_ms', 'chips', 'column', 'cost', 'cost_refresh', 'ended', 'id', 'issue', 'live', 'needs', 'revision', 'round', 'slice', 'slices', 'stage', 'started', 'state', 'status', 'status_line', 'title'];
  const a = cardOf(board, 'a');
  assert.deepEqual(Object.keys(a).sort(), keys);
  assert.equal(a.title, `${'x'.repeat(59)}…`);
  assert.equal(a.title.length, 60);
  assert.equal(a.issue, 7);
  assert.deepEqual(a.cost, { usd: 0.5, coverage: 'partial', as_of: '2026-11-03', generated: 'g1', estimate: true });
  assert.equal(a.cost_refresh, null);
  assert.equal(cardOf(board, 'b').cost, null);
  assert.equal(cardOf(board, 'b').issue, null);
  assert.deepEqual([a.round, a.slice, a.slices, a.status, a.state, a.ended], [1, 1, 1, 'running', 'active', null]);
  assert.deepEqual(a.chips, [{ slice: 1, round: 1, gate: { result: 'pending', raw: null }, verifier: { result: 'pending', raw: null }, critic: { result: 'skipped', raw: null } }]);
  assert.deepEqual(board.cards.map((c) => c.id), ['b', 'a'], 'newest first');

  for (const bad of [null, 'wrong']) {
    const r = await api(base, '/api/board', { token: bad });
    assert.deepEqual([r.status, r.body], [401, { error: 'missing or wrong token' }]);
  }
  // /api/runs is unchanged: no card keys.
  for (const r of runs.body.runs) for (const k of ['column', 'chips', 'live', 'needs', 'status_line', 'cost_refresh', 'state']) assert.ok(!(k in r), k);
  assert.ok(!('columns' in runs.body));
});

test('board B-11 per-run isolation', async (t) => {
  const { root } = setup(t);
  addRun(root, { id: 'A', stages: [st('triage', 'running')] });
  fs.writeFileSync(runPath(root, 'A', 'run.json'), '{ nope');
  addRun(root, { id: 'B', stages: [st('triage', 'running')] });
  addRun(root, { id: 'C', stages: [st('triage', 'running')] });
  fs.mkdirSync(costPath(root, 'C', ''), { recursive: true });
  fs.writeFileSync(costPath(root, 'C', 'summary.json'), '{ nope');
  fs.mkdirSync(ledgerPath(root), { recursive: true });
  fs.mkdirSync(runPath(root, 'not-a-run'), { recursive: true });

  const base = await boot(t, root, 'tok', { now: () => NOW });
  const res = await api(base, '/api/board');
  assert.equal(res.status, 200);
  const board = res.body;
  assert.equal(board.unreadable.length, 1);
  assert.equal(board.unreadable[0].id, 'A');
  assert.equal(typeof board.unreadable[0].error, 'string');
  assert.equal(cardOf(board, 'A'), undefined);
  assert.equal(cardOf(board, 'B').column, 'triage');
  assert.equal(cardOf(board, 'B').cost, null);
  assert.equal(typeof cardOf(board, 'C').cost.error, 'string');
  assert.equal(cardOf(board, 'C').column, 'triage');
  assert.deepEqual([board.ledger.runs, board.ledger.usd, typeof board.ledger.error], [null, null, 'string']);
  assert.equal(board.error, null);

  // A config that cannot load: an error banner, and every card in Other.
  const bad = setup(t);
  fs.writeFileSync(path.join(bad.root, '.factory', 'factory.yaml'), 'tier: nonsense\n');
  addRun(bad.root, { id: 'x1', stages: [st('triage', 'running')] });
  addRun(bad.root, { id: 'x2', status: 'done', stages: [st('pr', 'ok')] });
  const other = await boot(t, bad.root, 'tok', { now: () => NOW });
  const b2 = (await api(other, '/api/board')).body;
  assert.equal(typeof b2.error, 'string');
  assert.deepEqual(b2.cards.map((c) => c.column), ['other', 'other']);
  assert.deepEqual(b2.columns.map((c) => c.id), ['other']);
  assert.equal(b2.review_queue_max, null);
});

test('board B-12 board key is additive', async (t) => {
  const { root } = setup(t);
  const id = 'full';
  const at = (hms) => `2026-12-01T${hms}.000Z`;
  addRun(root, {
    id,
    stages: [st('implement', 'running', { agent: 'factory-implementer' }), st('verify', 'pending', { agent: 'factory-verifier', loop: { on_reject: 'implement' } })],
    events: [
      ev(at('10:00:05'), 'stage.start', { stage: 'implement' }),
      ev(at('10:00:06'), 'hook.PreToolUse', {}, { tool: 'Agent', description: 'Implement slice' }),
      hook(at('10:00:10'), 'SubagentStart', 'S1', { agent: 'factory:factory-implementer', agent_id: 'aImpl' }),
      ev(at('10:00:20'), 'hook.PreToolUse', { agent: 'factory:factory-implementer', agent_id: 'aImpl' }, { tool: 'Bash', command: 'npm test' }),
      ev(at('10:30:00'), 'verdict', { stage: 'verify' }, { verdict: 'REJECT', findings: '- no', slice: 1 }),
    ],
  });
  withGates(root, id);
  fs.writeFileSync(runPath(root, id, 'gates', 'full-1.json'), JSON.stringify({ ts: at('10:25:00'), status: 'RED', slice: 1, level: 'full', stage: 'implement', line: 'FACTORY_GATES: x' }));
  fs.writeFileSync(runPath(root, id, 'gates', 'approval-spec.json'), JSON.stringify({ name: 'spec', status: 'approved', requested: at('10:01:00'), decided: at('10:11:00'), artifact: 'spec/SPEC.md', by: 'x', comment: null }));
  const tokens = { input: 100, output: 10, cache_read: 300, cache_write_5m: 0, cache_write_1h: 0 };
  writeSummary(root, id, { usd: 0.02, tokens, by_stage: { implement: { messages: 2, tokens, usd: 0.02 } }, by_model: { 'claude-sonnet-5-5': { messages: 2, tokens, usd: 0.02 } } });
  fs.writeFileSync(costPath(root, id, 'records.jsonl'), [{ agent_id: 'aImpl', model: 'claude-sonnet-5-5', usd: 0.01 }, { agent_id: 'aImpl', model: 'claude-sonnet-5-5', usd: 0.01 }, { agent_id: 'other', model: 'x', usd: 5 }].map((r) => `${JSON.stringify(r)}\n`).join(''));

  const base = await boot(t, root, 'tok', { now: () => new Date(at('10:31:00')) });
  const res = await api(base, `/api/runs/${id}`);
  assert.equal(res.status, 200);
  const { board, ...rest } = res.body;
  assert.deepEqual(rest, JSON.parse(JSON.stringify(detail(root, id))), 'every earlier key is unchanged');
  assert.deepEqual(Object.keys(board).sort(), ['agents', 'card', 'economics', 'rounds']);
  assert.deepEqual(board.card, cardOf((await api(base, '/api/board')).body, id));
  assert.equal(board.card.round, 2);
  assert.deepEqual(board.rounds.map((r) => [r.slice, r.round, r.gate.result, r.verifier.result, r.ts]), [[1, 1, 'REJECT', 'REJECT', at('10:30:00')], [1, 2, 'pending', 'pending', null]]);

  assert.equal(board.agents.length, 1);
  const [agent] = board.agents;
  assert.deepEqual(Object.keys(agent).sort(), ['agent', 'agent_id', 'ended', 'last_seen', 'model_seen', 'ms', 'role', 'round', 'slice', 'stage', 'started', 'state', 'status', 'usd']);
  assert.deepEqual([agent.agent_id, agent.role, agent.stage, agent.state, agent.status, agent.usd, agent.model_seen, agent.ms], ['aImpl', 'implementer', 'implement', 'running', 'Bash npm test', 0.02, 'claude-sonnet-5-5', 10000]);

  assert.deepEqual(board.economics, {
    by_stage: { implement: 0.02 }, by_model: { 'claude-sonnet-5-5': { usd: 0.02, tokens } },
    working_ms: 10000, waiting_ms: 600000, waits: [{ gate: 'spec', requested: at('10:01:00'), decided: at('10:11:00'), ms: 600000 }],
    cache_hit_rate: 0.75, coverage: 'full', as_of: '2026-11-03', label: 'Estimate from API list prices as of 2026-11-03',
  });

  // No cost data: the agent has no usd or model, and the economics are empty rather than missing.
  addRun(root, { id: 'bare', stages: [st('implement', 'running')] });
  withGates(root, 'bare');
  const bare = (await api(base, '/api/runs/bare')).body.board;
  assert.deepEqual(bare.agents, []);
  assert.deepEqual([bare.economics.by_stage, bare.economics.by_model, bare.economics.cache_hit_rate, bare.economics.label], [{}, {}, null, null]);
});

test('board B-14 /api/economics label, no writes, error', async (t) => {
  const { root } = setup(t);
  writeLedger(root, [row('l1', 1, '2026-11-01T10:00:00.000Z'), row('l2', 2, '2026-11-02T10:00:00.000Z', 'partial')]);
  const tokens = { input: 3, output: 1, cache_read: 12, cache_write_5m: 0, cache_write_1h: 0 };
  addRun(root, { id: 'live', created: '2026-11-03T10:00:00.000Z', stages: [st('triage', 'running')] });
  writeSummary(root, 'live', { usd: 4, tokens, messages: 6 });

  const base = await boot(t, root, 'tok', { now: () => NOW });
  const before = fs.readFileSync(ledgerPath(root));
  const res = await api(base, '/api/economics');
  assert.equal(res.status, 200);
  const e = res.body;
  assert.deepEqual(Object.keys(e).sort(), ['as_of', 'cache_hit_rate', 'label', 'median', 'runs', 'totals']);
  assert.equal(e.label, `Estimate from API list prices as of ${e.as_of}`);
  assert.equal(typeof e.as_of, 'string');
  assert.deepEqual(e.runs.map((r) => r.run), ['live', 'l2', 'l1']);
  assert.equal(e.totals.runs, 3);
  assert.equal(e.totals.usd, 7);
  const k = e.totals.tokens;
  assert.equal(e.cache_hit_rate, k.cache_read / (k.input + k.cache_read + k.cache_write_5m + k.cache_write_1h));
  assert.equal(e.cache_hit_rate, 12 / 17);
  assert.deepEqual(e.median, { usd: 2.5, messages: 3.5, over: 2, excluded: 1 });
  assert.deepEqual(fs.readFileSync(ledgerPath(root)), before, 'the ledger is byte-identical');
  assert.deepEqual(fs.readdirSync(path.dirname(ledgerPath(root))).filter((f) => f.includes('ledger')), ['ledger.jsonl']);
  assert.equal((await api(base, '/api/economics', { token: null })).status, 401);

  fs.mkdirSync(runPath(root, 'bad'), { recursive: true });
  fs.writeFileSync(runPath(root, 'bad', 'run.json'), '{ nope');
  const broken = await api(base, '/api/economics');
  assert.equal(broken.status, 500);
  assert.equal(typeof broken.body.error, 'string');
  assert.equal(Object.keys(broken.body).length, 1);
  const board = await api(base, '/api/board');
  assert.equal(board.status, 200);
  assert.equal(board.body.unreadable[0].id, 'bad');
});

test('board B-15 no transcript is read', async (t) => {
  const fx = fxBasic(t);
  const saved = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = fx.claudeDir;
  t.after(() => { if (saved === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = saved; });
  withGates(fx.root, fx.id);
  fs.rmSync(fx.tri);
  fs.mkdirSync(fx.tri);
  fs.chmodSync(fx.spec, 0o000);
  t.after(() => { try { fs.chmodSync(fx.spec, 0o644); } catch { /* removed with the fixture */ } });
  const base = await boot(t, fx.root, 'tok', { now: () => NOW });

  for (const p of ['/api/board', `/api/runs/${fx.id}`, '/api/economics', '/api/projects', '/api/projects/economics']) {
    const res = await api(base, p);
    assert.equal(res.status, 200, p);
  }
  const board = (await api(base, '/api/board')).body;
  assert.equal(cardOf(board, fx.id).cost, null);
  assert.equal((await api(base, `/api/runs/${fx.id}`)).body.board.card.cost, null);
  assert.equal(fs.existsSync(runPath(fx.root, fx.id, 'cost')), false, 'a refresh would have created cost/');
});

test('board B-16 blank reject is 400', async (t) => {
  const marker = path.join(tmp(t, 'marker-'), 'resumed');
  const command = [process.execPath, '-e', `require('fs').writeFileSync(process.argv[1], 'x')`, marker];
  const { root } = setup(t, `dashboard:\n  resume_command: ${JSON.stringify(command)}\n`);
  addRun(root, { id: 'g', status: 'awaiting_human', extra: { unattended: true } });
  withGates(root, 'g');
  fs.mkdirSync(runPath(root, 'g', 'logs'), { recursive: true });
  for (const name of ['spec', 'architect', 'arch2']) requestGate(root, { id: 'g' }, name);
  const base = await boot(t, root, 'tok', { now: () => NOW });
  const events = () => fs.readFileSync(runPath(root, 'g', 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).type);

  for (const body of [{ decision: 'reject' }, { decision: 'reject', comment: '' }, { decision: 'reject', comment: '   ' }, { decision: 'reject', comment: null }]) {
    const res = await api(base, '/api/gates/g/spec', { method: 'POST', body });
    assert.deepEqual([res.status, res.body], [400, { error: 'comment required' }], JSON.stringify(body));
  }
  assert.equal(readGate(root, 'g', 'spec').status, 'pending');
  assert.ok(!events().includes('gate.decided'));
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!fs.existsSync(marker), 'no resume');
  assert.ok(!events().includes('resume.spawned'));

  const rejected = await api(base, '/api/gates/g/spec', { method: 'POST', body: { decision: 'reject', comment: 'fix X' } });
  assert.equal(rejected.status, 200);
  assert.deepEqual([rejected.body.gate.status, rejected.body.gate.comment], ['rejected', 'fix X']);
  const approved = await api(base, '/api/gates/g/architect', { method: 'POST', body: { decision: 'approve', comment: '   ' } });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.gate.status, 'approved');
  // Other errors keep their messages; the chat command still rejects without a comment.
  assert.equal((await api(base, '/api/gates/g/architect', { method: 'POST', body: { decision: 'approve' } })).body.error, 'gate "architect" was already approved');
  assert.equal((await api(base, '/api/gates/g/arch2', { method: 'POST', body: { decision: 'maybe' } })).body.error, 'decision must be approve or reject');
  assert.equal((await api(base, '/api/gates/g/nope', { method: 'POST', body: { decision: 'approve' } })).body.error, 'no gate "nope" on run g');
  const cli = spawnSync(process.execPath, [BIN, 'gate', 'decide', 'arch2', 'reject', '--run', 'g'], { cwd: root, encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(readGate(root, 'g', 'arch2').status, 'rejected');
});

// ---- slice 5: `/` serves the board ---------------------------------------------------------------------

test('board B-29 root serves the board, classic unchanged', async (t) => {
  const { root } = setup(t);
  const base = await boot(t, root, 'tok');
  const board = fs.readFileSync(path.join(DASH, 'board.html'));
  const classic = fs.readFileSync(path.join(DASH, 'index.html'));
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

  for (const url of ['/', '/?t=tok', '/board.html']) {
    const res = await fetch(`${base}${url}`);
    assert.equal(res.status, 200, url);
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8', url);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(Buffer.compare(bytes, board), 0, `${url} is the board page`);
    assert.ok(bytes.toString().includes('<script src="board.js" type="module"></script>'), url);
  }
  const res = await fetch(`${base}/index.html`);
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(sha(bytes), 'a863f0c65d63ac4bd710c327e8d19d08f5a0fd8c80faad6b11a9dfe949a15b4f', 'the classic bytes are the ones B-65 pins');

  // The board links to the classic page (from the header it draws), and both dist trees match the source.
  assert.ok(fs.readFileSync(path.join(DASH, 'board.js'), 'utf8').includes('index.html?t='));
  assert.ok(fs.existsSync(path.join(DASH, 'drawer.js')));
  for (const target of ['claude', 'antigravity']) {
    for (const name of ['board.html', 'board.js', 'drawer.js', 'board.css', 'index.html']) {
      assert.equal(Buffer.compare(fs.readFileSync(path.join(DIST, target, 'dashboard', name)), fs.readFileSync(path.join(DASH, name))), 0, `dist/${target}/${name}`);
    }
  }
  const skill = fs.readFileSync(fileURLToPath(new URL('../../../src/skills/dashboard/SKILL.md', import.meta.url)), 'utf8');
  assert.match(skill, /index\.html/);
  assert.match(skill, /classic/i);

  // Central mode: `/` serves the board page (slice 6, B-47; it was 404 until the central page existed).
  const home = tmp(t, 'home-');
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = home;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const central = await boot(t, null, 'tok', { central: true });
  const none = await fetch(`${central}/`);
  assert.equal(none.status, 200);
  assert.equal(Buffer.compare(Buffer.from(await none.arrayBuffer()), board), 0);
});

test('board B-47 central mode serves every module board.js needs, and markdown.js is still 404', async (t) => {
  const seen = new Set();
  const walk = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const m of fs.readFileSync(path.join(DASH, name), 'utf8').matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) walk(path.basename(m[1] || m[2]));
  };
  walk('board.js');
  const needed = ['board.html', 'board.css', ...seen];
  assert.ok(needed.includes('drawer.js') && needed.includes('board.js'));

  const home = tmp(t, 'home-');
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = home;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const central = await boot(t, null, 'tok', { central: true });
  for (const name of needed) {
    const res = await fetch(`${central}/${name}`);
    assert.equal(res.status, 200, `${name} must be served in central mode (it is statically imported by the board)`);
  }
  for (const name of CLASSIC) assert.equal((await fetch(`${central}/${name}`)).status, 404, name);
});
