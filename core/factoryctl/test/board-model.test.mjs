import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, loadDefaults } from '../lib/config.mjs';
import { loadRun, nextAction } from '../lib/run.mjs';
import { buildBoard } from '../lib/board.mjs';
import { modelFor, buildColumns, placeRun, roundOf, roundsOf, chipFor, agentState, buildAgents, buildCard } from '../dashboard/board-model.js';
import { setup, addRun, ev, hook } from './cost-fixtures.mjs';

const stage = (id, status = 'pending', extra = {}) => ({ id, status, ...extra });
const colOf = (columns, id) => columns.find((c) => c.id === id);

test('board B-05 columns, roles, configured model parity', (t) => {
  const cfg = loadDefaults();
  const columns = buildColumns(cfg, [], []);
  assert.deepEqual(columns.map((c) => c.id), ['triage', 'architect', 'spec', 'implement', 'verify', 'critique', 'pr', 'done']);
  assert.deepEqual(columns.map((c) => c.label), ['Triage', 'Architect', 'Spec', 'Implement', 'Verify', 'Critique', 'PR review', 'Done']);
  assert.deepEqual(columns.map((c) => c.role), ['triager', 'architect + 3 proposers', 'specifier', 'implementer', 'verifier', 'critic', 'you (GitHub)', '']);
  assert.deepEqual(columns.map((c) => c.model), ['sonnet', 'opus', 'sonnet', 'sonnet', 'opus', 'opus', null, null]);
  assert.deepEqual(columns.map((c) => c.kind), ['agent', 'agent', 'agent', 'agent', 'agent', 'agent', 'human', 'done']);
  assert.deepEqual(colOf(columns, 'implement').stages, ['implement', 'revise'], 'revise folds into Implement');
  for (const c of columns) assert.deepEqual(Object.keys(c).sort(), ['count', 'dimmed', 'id', 'kind', 'label', 'model', 'role', 'stages'], c.id);

  // Count and dimming: a column is dimmed when its stage is skipped on every run that has it; it stays present.
  const runs = [
    { stages: [stage('implement', 'ok'), stage('critique', 'skipped')] },
    { stages: [stage('implement', 'ok'), stage('critique', 'skipped')] },
  ];
  const cards = [{ column: 'implement' }, { column: 'implement' }, { column: 'done' }];
  const counted = buildColumns(cfg, runs, cards);
  assert.deepEqual([colOf(counted, 'critique').count, colOf(counted, 'critique').dimmed], [0, true]);
  assert.deepEqual([colOf(counted, 'implement').count, colOf(counted, 'implement').dimmed], [2, false]);
  assert.equal(colOf(counted, 'done').count, 1);
  assert.equal(colOf(counted, 'triage').dimmed, false, 'no run has it, so nothing to dim');
  const mixed = buildColumns(cfg, [...runs, { stages: [stage('critique', 'pending')] }], []);
  assert.equal(colOf(mixed, 'critique').dimmed, false);
  assert.equal(colOf(counted, 'other'), undefined, 'Other exists only when a card is placed there');
  const withOther = buildColumns(cfg, [], [{ column: 'other' }]);
  assert.deepEqual(withOther.map((c) => c.id).slice(-2), ['other', 'done'], 'Done stays last');
  assert.equal(colOf(withOther, 'other').count, 1);
  assert.deepEqual(buildColumns(null, [], [{ column: 'other' }]).map((c) => c.id), ['other'], 'no config: only Other');
  assert.deepEqual(buildColumns(null, [], []), []);

  // A custom pipeline, stage.model and model_tier, and a stage with no agent.
  const custom = {
    models: { fast: 'f-model', deep: 'd-model' },
    pipeline: [
      { id: 'plan', agent: 'factory-planner', model: 'pinned' },
      { id: 'code', agent: 'factory-coder', model_tier: 'deep' },
      { id: 'redo', agent: 'factory-coder', trigger: 'again' },
      { id: 'triage', agent: 'factory-triager' },
      { id: 'pr', gate: 'human_pr' },
    ],
  };
  const cc = buildColumns(custom, [], []);
  assert.deepEqual(cc.map((c) => [c.id, c.model, c.role]), [['plan', 'pinned', 'planner'], ['code', 'd-model', 'coder'], ['triage', 'f-model', 'triager'], ['pr', null, 'you (GitHub)'], ['done', null, '']]);
  assert.deepEqual(colOf(cc, 'code').stages, ['code', 'redo']);
  assert.equal(modelFor({ id: 'x', agent: 'a' }, custom), 'd-model');
  assert.equal(modelFor({ id: 'implement', agent: 'a' }, custom), 'f-model');
  assert.equal(modelFor({ id: 'x', agent: 'a', model_tier: 'nope' }, custom), null);
  assert.equal(modelFor({ id: 'x' }, custom), null);
  assert.equal(modelFor({ id: 'x', agent: 'a' }, null), null);

  // A stage id the config lacks goes to Other.
  const odd = { id: 'o', status: 'running', stages: [stage('mystery', 'running')] };
  assert.deepEqual(placeRun(odd, cc), { stage: 'mystery', column: 'other' });
  assert.deepEqual(placeRun({ status: 'running', stages: [stage('code', 'running')] }, cc), { stage: 'code', column: 'code' });
  assert.equal(placeRun({ status: 'running', stages: [stage('code', 'running')] }, []).column, 'other');

  // Parity: the header model equals what `run next` would return, for every default stage.
  const { root } = setup(t, 'pipeline:\n  - { id: critique, when: always }\n');
  const pipeline = loadConfig(root).pipeline;
  assert.deepEqual(pipeline.map((s) => s.id), loadDefaults().pipeline.map((s) => s.id));
  pipeline.forEach((s, i) => {
    const stages = pipeline.map((p, j) => ({ ...p, status: j < i ? 'ok' : 'pending', iterations: 0, red: 0, verdict: null, ...(p.trigger ? { triggered: j === i } : {}) }));
    addRun(root, { id: `parity-${s.id}`, stages, extra: { slice: 1, slices: 1, pr: null } });
    const action = nextAction(root, loadRun(root, `parity-${s.id}`));
    assert.equal(action.stage, s.id, `next stage is ${s.id}`);
    assert.equal(modelFor(s, loadConfig(root)), action.model, `model of ${s.id}`);
  });

  // Overrides in the config are honoured and still equal the next action.
  const tuned = setup(t, 'models: { fast: haiku, deep: opus-x }\npipeline:\n  - { id: triage, model: pinned-model }\n  - { id: spec, model_tier: deep }\n');
  const tcfg = loadConfig(tuned.root);
  tcfg.pipeline.slice(0, 3).forEach((s, i) => {
    const stages = tcfg.pipeline.map((p, j) => ({ ...p, status: j < i ? 'ok' : 'pending', iterations: 0, red: 0, verdict: null, ...(p.trigger ? { triggered: false } : {}) }));
    addRun(tuned.root, { id: `tuned-${s.id}`, stages, extra: { slice: 1, slices: 1 } });
    assert.equal(modelFor(s, tcfg), nextAction(tuned.root, loadRun(tuned.root, `tuned-${s.id}`)).model, s.id);
  });
  assert.deepEqual(['triage', 'architect', 'spec'].map((id) => modelFor(tcfg.pipeline.find((s) => s.id === id), tcfg)), ['pinned-model', 'opus-x', 'opus-x']);

  // The header ignores the model the hook recorded for the triager.
  const hooked = setup(t);
  addRun(hooked.root, {
    id: 'hooked',
    stages: [stage('triage', 'running', { agent: 'factory-triager' })],
    events: [
      hook(t0('10:00:10'), 'SubagentStart', 'S1', { agent: 'factory:factory-triager', agent_id: 'aTri' }),
      hook(t0('10:00:40'), 'SubagentStop', 'S1', { agent: 'factory:factory-triager', agent_id: 'aTri', model: 'claude-opus-5-5' }),
    ],
  });
  const board = buildBoard(hooked.root, { now: new Date(t0('10:01:00')) });
  assert.equal(colOf(board.columns, 'triage').model, 'sonnet');
  assert.ok(!JSON.stringify(board.columns).includes('claude-opus-5-5'));
});

const t0 = (hms) => `2026-12-01T${hms}.000Z`;

const verdict = (ts, stageId, v, slice, noSlice = false) => ev(ts, 'verdict', { stage: stageId }, noSlice ? { verdict: v } : { verdict: v, slice });
const STAGES = [
  stage('implement'), stage('spec'),
  stage('verify', 'ok', { loop: { on_reject: 'implement' } }),
  stage('critique', 'pending', { loop: { on_reject: 'implement' } }),
  stage('pr'),
];
const gate = (ts, status, slice, level = 'full') => ({ ts, status, slice, level });

test('board B-07 round derivation and chips', () => {
  const none = [];
  assert.equal(roundOf(none, STAGES, 1), 1);
  const one = [verdict(t0('10:10:00'), 'verify', 'REJECT', 1)];
  assert.equal(roundOf(one, STAGES, 1), 2);
  const two = [...one, verdict(t0('10:20:00'), 'verify', 'ACCEPT', 1), verdict(t0('10:30:00'), 'critique', 'REJECT', 1)];
  assert.equal(roundOf(two, STAGES, 1), 3, 'a critique REJECT counts, an ACCEPT does not');
  // A REJECT in another slice, a retry, an event without a slice (slice 1) and a verdict at a stage with no on_reject.
  const other = [verdict(t0('10:10:00'), 'verify', 'REJECT', 2), ev(t0('10:11:00'), 'run.retried', {}, { was: 'x' }), verdict(t0('10:12:00'), 'spec', 'REJECT', 1)];
  assert.equal(roundOf(other, STAGES, 1), 1);
  assert.equal(roundOf(other, STAGES, 2), 2);
  assert.equal(roundOf([verdict(t0('10:10:00'), 'verify', 'REJECT', 0, true)], STAGES, 1), 2);
  assert.equal(roundOf([verdict(t0('10:10:00'), 'verify', 'REJECT', 0, true)], STAGES, 2), 1);
  assert.equal(roundOf(undefined, STAGES), 1);

  // Chips per (slice, round): windows run from the previous rejecting verdict (exclusive) to this one (inclusive).
  const events = [
    verdict(t0('10:10:00'), 'verify', 'REJECT', 1),
    verdict(t0('10:30:00'), 'verify', 'ACCEPT', 1),
    verdict(t0('11:10:00'), 'verify', 'ACCEPT', 2),
  ];
  const gates = [
    gate(t0('10:00:00'), 'RED', 1),
    gate(t0('10:01:00'), 'GREEN', 1, 'fast'),
    gate(t0('10:20:00'), 'GREEN', 1),
    gate(t0('11:00:00'), 'MISCONFIGURED', 2, 'deep'),
  ];
  const rounds = roundsOf(events, STAGES, gates, 2);
  assert.deepEqual(rounds.map((r) => [r.slice, r.round, r.ts]), [[1, 1, t0('10:10:00')], [1, 2, null], [2, 1, null]]);
  assert.deepEqual(rounds[0].gate, { result: 'REJECT', raw: 'RED' }, 'fast gates are ignored');
  assert.deepEqual(rounds[0].verifier, { result: 'REJECT', raw: 'REJECT' });
  assert.deepEqual(rounds[0].critic, { result: 'pending', raw: null });
  assert.deepEqual(rounds[1].gate, { result: 'PASS', raw: 'GREEN' });
  assert.deepEqual(rounds[1].verifier, { result: 'PASS', raw: 'ACCEPT' });
  assert.deepEqual(rounds[2].gate, { result: 'REJECT', raw: 'MISCONFIGURED' });
  assert.deepEqual(rounds[2].verifier, { result: 'PASS', raw: 'ACCEPT' }, 'slice 2 has its own verdict');
  assert.deepEqual(roundsOf([], STAGES, [], 1).map((r) => [r.slice, r.round]), [[1, 1]]);

  const skipped = STAGES.map((s) => (s.id === 'critique' ? { ...s, status: 'skipped' } : s));
  assert.deepEqual(roundsOf(events, skipped, gates, 1)[0].critic, { result: 'skipped', raw: null });
  assert.deepEqual(roundsOf(events, skipped, gates, 1)[1].critic, { result: 'skipped', raw: null });

  assert.deepEqual(chipFor('GREEN'), { result: 'PASS', raw: 'GREEN' });
  assert.deepEqual(chipFor('ACCEPT'), { result: 'PASS', raw: 'ACCEPT' });
  assert.deepEqual(chipFor('RED'), { result: 'REJECT', raw: 'RED' });
  assert.deepEqual(chipFor('MISCONFIGURED'), { result: 'REJECT', raw: 'MISCONFIGURED' });
  assert.deepEqual(chipFor('REJECT'), { result: 'REJECT', raw: 'REJECT' });
  assert.deepEqual(chipFor(null), { result: 'pending', raw: null });
  assert.deepEqual(chipFor(undefined), { result: 'pending', raw: null });
  assert.deepEqual(chipFor('GREEN', { skipped: true }), { result: 'skipped', raw: null });
});

test('board B-08 liveness boundaries and live line', () => {
  const now = new Date(t0('12:00:00'));
  const ago = (s) => new Date(now.getTime() - s * 1000).toISOString();
  const agent = (over = {}) => ({ started: ago(7200), ended: null, last_seen: ago(0), open_tool: false, ...over });

  assert.equal(agentState(agent({ ended: ago(5), last_seen: ago(5) }), 'running', now), 'done');
  assert.equal(agentState(agent({ ended: ago(5) }), 'blocked', now), 'done', 'a stop wins over the run status');
  for (const status of ['blocked', 'awaiting_human', 'done', 'failed', 'pr_open']) assert.equal(agentState(agent(), status, now), 'ended', status);
  assert.equal(agentState(agent({ last_seen: ago(9 * 60 + 59) }), 'running', now), 'running');
  assert.equal(agentState(agent({ last_seen: ago(10 * 60) }), 'running', now), 'stale');
  assert.equal(agentState(agent({ last_seen: ago(10 * 60 + 1) }), 'running', now), 'stale');
  // An open tool call extends the window to run_timeout_min.
  assert.equal(agentState(agent({ last_seen: ago(89 * 60 + 59), open_tool: true }), 'running', now, 90), 'running');
  assert.equal(agentState(agent({ last_seen: ago(90 * 60), open_tool: true }), 'running', now, 90), 'stale');
  assert.equal(agentState(agent({ last_seen: ago(90 * 60 + 1), open_tool: true }), 'running', now, 90), 'stale');
  assert.equal(agentState(agent({ last_seen: ago(29 * 60), open_tool: true }), 'running', now, 30), 'running');
  assert.equal(agentState(agent({ last_seen: ago(11 * 60), open_tool: false }), 'running', now, 90), 'stale');
  assert.equal(agentState(agent({ started: null }), 'running', now), 'unknown');
  assert.equal(agentState(agent({ started: null, ended: ago(1) }), 'running', now), 'done');

  // Rows from hook events: named agents only, an agent with events but no start is unknown.
  const events = [
    ev(t0('10:00:00'), 'stage.start', { stage: 'architect' }),
    ev(t0('10:00:01'), 'hook.PreToolUse', {}, { tool: 'Agent', description: 'Propose approach one' }),
    ev(t0('10:00:02'), 'hook.PreToolUse', {}, { tool: 'Agent', description: 'Propose approach two' }),
    hook(t0('10:00:05'), 'SubagentStart', 'S', { agent: 'factory:factory-proposer', agent_id: 'p1' }),
    hook(t0('10:00:06'), 'SubagentStart', 'S', { agent: 'factory:factory-proposer', agent_id: 'p2' }),
    ev(t0('10:00:07'), 'hook.PreToolUse', { agent: 'factory:factory-proposer', agent_id: 'p1' }, { tool: 'Read', file: 'a.md' }),
    hook(t0('10:30:00'), 'SubagentStop', 'S', { agent: 'factory:factory-proposer', agent_id: 'p1' }),
    hook(t0('10:30:01'), 'SubagentStop', 'S', { agent_id: 'helper' }),
    ev(t0('10:31:00'), 'hook.PreToolUse', { agent: 'factory:factory-proposer', agent_id: 'late' }, { tool: 'Bash', command: 'ls' }),
    ev(t0('10:31:10'), 'hook.PreToolUse', { agent: 'factory:factory-proposer', agent_id: 'p2' }, { tool: 'Grep', command: 'foo' }),
  ];
  const rows = buildAgents(events, { status: 'running', now: new Date(t0('10:31:30')), timeoutMin: 90, slice: 1, stages: [] });
  assert.deepEqual(rows.map((r) => [r.agent_id, r.role, r.state, r.stage, r.slice, r.round]), [
    ['p1', 'proposer', 'done', 'architect', 1, 1],
    ['p2', 'proposer', 'running', 'architect', 1, 1],
    ['late', 'proposer', 'unknown', 'architect', 1, 1],
  ]);
  assert.deepEqual(rows.map((r) => r.status), ['Propose approach one', 'Grep foo', null], 'the last tool while running, else the Agent-call description');
  assert.equal(rows[0].ms, 30 * 60000 - 5000);

  // The live line.
  const run = (status, stages, extra = {}) => ({ id: 'r', task: 'x', status, created: t0('09:00:00'), slice: 1, slices: 1, stages, ...extra });
  const cols = buildColumns(loadDefaults(), [], []);
  const card = (r, evs, at) => buildCard({ run: r, events: evs, approvals: [], gates: [], columns: cols, cost: null, status_line: null, timeoutMin: 90 }, at);
  const fx = (list) => list.map(([ts, type, extra, data]) => ev(t0(ts), type, extra, data));
  const proposers = fx([
    ['10:00:00', 'stage.start', { stage: 'architect' }],
    ['10:00:05', 'hook.SubagentStart', { agent: 'factory:factory-proposer', agent_id: 'p1' }],
    ['10:00:06', 'hook.SubagentStart', { agent: 'factory:factory-proposer', agent_id: 'p2' }],
    ['10:00:07', 'hook.SubagentStart', { agent: 'factory:factory-proposer', agent_id: 'p3' }],
    ['10:05:00', 'hook.SubagentStop', { agent_id: 'p1', agent: 'factory:factory-proposer' }],
    ['10:05:01', 'hook.SubagentStop', { agent_id: 'p2', agent: 'factory:factory-proposer' }],
  ]);
  const arch = run('running', [stage('architect', 'running')]);
  const c1 = card(arch, proposers, new Date(t0('10:06:00')));
  assert.deepEqual(c1.live, { text: '3 proposers, 1 running', running: 1, total: 3, stale: 0, mode: 'agents' });
  assert.deepEqual([c1.stage, c1.column], ['architect', 'architect']);

  const solo = fx([
    ['10:00:00', 'stage.start', { stage: 'implement' }],
    ['10:00:05', 'hook.SubagentStart', { agent: 'factory:factory-implementer', agent_id: 'i1' }],
  ]);
  const impl = run('running', [stage('implement', 'running')]);
  assert.deepEqual(card(impl, solo, new Date(t0('10:02:00'))).live, { text: 'implementer running', running: 1, total: 1, stale: 0, mode: 'agents' });
  const stale = card(impl, solo, new Date(t0('10:12:05'))).live;
  assert.deepEqual(stale, { text: 'implementer: no signal for 12 min', running: 0, total: 1, stale: 1, mode: 'agents' });

  const noAgents = fx([['10:00:00', 'stage.start', { stage: 'implement' }], ['10:01:00', 'gates.result', { stage: 'implement' }]]);
  assert.deepEqual(card(impl, noAgents, new Date(t0('10:04:30'))).live, { text: 'implement · last activity 3 min ago', running: 0, total: 0, stale: 0, mode: 'stage' });

  for (const status of ['awaiting_human', 'blocked', 'done', 'pr_open', 'failed']) {
    assert.equal(card(run(status, [stage('implement', 'ok')]), solo, new Date(t0('10:02:00'))).live.text, null, status);
  }
  assert.equal(card(run('done', [stage('implement', 'ok')]), noAgents, new Date(t0('10:04:30'))).live.mode, 'stage');
});

test('a card counts agent time and time waiting on a person, not a pause in between', () => {
  const day = (d, hms) => `2026-12-${String(d).padStart(2, '0')}T${hms}.000Z`;
  const cols = buildColumns(loadDefaults(), [], []);
  const events = [
    ev(day(1, '10:00:00'), 'hook.SubagentStart', { agent: 'factory:factory-implementer', agent_id: 'a1' }, { session: 'S' }),
    ev(day(1, '10:10:00'), 'hook.SubagentStop', { agent: 'factory:factory-implementer', agent_id: 'a1' }, { session: 'S' }),
    // five days pass (a usage limit), then a second agent works for twenty minutes
    ev(day(6, '10:00:00'), 'hook.SubagentStart', { agent: 'factory:factory-verifier', agent_id: 'a2' }, { session: 'S' }),
    ev(day(6, '10:20:00'), 'hook.SubagentStop', { agent: 'factory:factory-verifier', agent_id: 'a2' }, { session: 'S' }),
  ];
  const run = { id: 'r', task: 'x', status: 'pr_open', created: day(1, '09:00:00'), slice: 1, slices: 1, stages: [stage('implement', 'ok'), stage('verify', 'ok')] };
  const approvals = [{ name: 'spec', status: 'approved', requested: day(1, '09:30:00'), decided: day(1, '09:32:00') }];
  const card = buildCard({ run, events, approvals, gates: [], columns: cols, cost: null, status_line: null, timeoutMin: 90 }, new Date(day(7, '09:00:00')));
  assert.equal(card.active_ms, (10 + 20 + 2) * 60000, 'ten and twenty minutes of agents plus two waiting on a person');
  assert.ok(Date.parse(day(7, '09:00:00')) - Date.parse(card.started) > 5 * 86400000, 'the wall time is far longer');
  assert.equal(buildCard({ run, events: [], approvals: [], gates: [], columns: cols, cost: null, status_line: null, timeoutMin: 90 }, new Date(day(7, '09:00:00'))).active_ms, 0, 'no agents and no waits is zero');
});
