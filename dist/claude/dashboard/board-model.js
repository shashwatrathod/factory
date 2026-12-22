// The board's logic: columns, placement, rounds, chips, liveness, the live line and the card.
// Pure functions, no dependencies, no node: imports. `now` is always passed in (a Date or an ISO string).
// They take parsed run data and return plain objects; escaping is the renderer's job.
import { ms, unionMs, waitingMs } from './economics-model.js';

const FAST = ['triage', 'spec', 'implement', 'revise'];
const TEN_MIN = 600000;
const STATE = { running: 'active', awaiting_human: 'waiting', blocked: 'blocked', failed: 'failed', pr_open: 'pr', done: 'done' };
const CHIP = { GREEN: 'PASS', ACCEPT: 'PASS', RED: 'REJECT', MISCONFIGURED: 'REJECT', REJECT: 'REJECT' };

/**
 * The model a stage is configured to run on. This copies the rule in `nextAction` (run.mjs); a parity test
 * keeps the two equal. The model a hook recorded is never used: it can be wrong.
 */
export const modelFor = (stage, cfg) =>
  stage.model || (stage.agent ? (cfg?.models?.[stage.model_tier || (FAST.includes(stage.id) ? 'fast' : 'deep')] ?? null) : null);

const roleOf = (name) => String(name || '').replace(/^.*:/, '').replace(/^factory-/, '');
const label = (id) => (id === 'pr' ? 'PR review' : id.charAt(0).toUpperCase() + id.slice(1));
/** A task's first line, at most 60 characters. Counted by code point, so a surrogate pair is never split. */
export const titleOf = (task) => {
  const chars = Array.from(String(task ?? '').split('\n')[0].trim());
  return chars.length > 60 ? `${chars.slice(0, 59).join('')}…` : chars.join('');
};

/**
 * One column per pipeline stage, then Other (only when a card sits there), then Done.
 * A stage with a trigger (revise) joins the first column with the same agent. `runs` are parsed run.json objects
 * (a column is dimmed when its stage is skipped on every run that has it); `cards` give the counts.
 */
export function buildColumns(cfg, runs = [], cards = []) {
  const cols = [];
  const agentOf = {};
  const make = (id, lab, kind, over = {}) => ({ id, label: lab, stages: [], role: '', model: null, kind, count: 0, dimmed: false, ...over });
  for (const s of cfg?.pipeline || []) {
    const home = s.trigger && s.agent && cols.find((c) => agentOf[c.id] === s.agent);
    if (home) { home.stages.push(s.id); continue; }
    agentOf[s.id] = s.agent;
    const n = s.debate?.proposers;
    const role = s.agent ? roleOf(s.agent) + (n ? ` + ${n} proposers` : '') : s.id === 'pr' ? 'you (GitHub)' : 'you';
    cols.push(make(s.id, label(s.id), s.agent ? 'agent' : 'human', { stages: [s.id], role, model: modelFor(s, cfg) }));
  }
  if (cards.some((c) => c.column === 'other')) cols.push(make('other', 'Other', 'other'));
  if (cfg) cols.push(make('done', 'Done', 'done'));
  for (const c of cols) {
    c.count = cards.filter((x) => x.column === c.id).length;
    const own = runs.map((r) => (r.stages || []).filter((s) => c.stages.includes(s.id))).filter((l) => l.length);
    c.dimmed = own.length > 0 && own.every((l) => l.every((s) => s.status === 'skipped'));
  }
  return cols;
}

/** The stage a run is at and the column its card sits in. A stage the columns lack goes to Other. */
export function placeRun(run, columns) {
  const home = (stage) => columns.find((c) => c.stages.includes(stage))?.id ?? 'other';
  if (run.status === 'done') return { stage: 'done', column: columns.some((c) => c.id === 'done') ? 'done' : 'other' };
  if (run.status === 'pr_open') return { stage: 'pr', column: home('pr') };
  const list = run.stages || [];
  const hit = list.find((s) => ['running', 'gated', 'failed'].includes(s.status))
    || list.find((s) => s.status === 'pending' && !s.trigger)
    || list.findLast((s) => s.status !== 'skipped');
  return hit ? { stage: hit.id, column: home(hit.id) } : { stage: null, column: 'other' };
}

// ---- rounds and chips ------------------------------------------------------------------------

/** REJECT verdicts at stages that loop back (`loop.on_reject`), with their slice (1 when the event has none). */
const rejects = (events, stages) => {
  const on = new Set((stages || []).filter((s) => s.loop?.on_reject).map((s) => s.id));
  return (events || []).filter((e) => e.type === 'verdict' && on.has(e.stage) && e.data?.verdict === 'REJECT').map((e) => ({ ts: e.ts, slice: e.data?.slice ?? 1 }));
};

/** 1 plus the number of rejecting verdicts in this slice. A retry or another slice changes nothing. */
export const roundOf = (events, stages, slice = 1) => 1 + rejects(events, stages).filter((r) => r.slice === slice).length;

/** A raw gate or verdict value as a chip: GREEN and ACCEPT are PASS, RED, MISCONFIGURED and REJECT are REJECT. */
export const chipFor = (raw, { skipped = false } = {}) =>
  skipped ? { result: 'skipped', raw: null } : { result: (raw && CHIP[raw]) || 'pending', raw: raw ?? null };

/**
 * One entry per (slice, round) up to `slices`. A round's window runs from the previous rejecting verdict
 * (exclusive) to its own (inclusive); the current round is open and has `ts: null`.
 */
export function roundsOf(events, stages, gates, slices = 1) {
  const rej = rejects(events, stages);
  const crit = (stages || []).find((s) => s.id === 'critique');
  const out = [];
  for (let slice = 1; slice <= slices; slice++) {
    const ends = rej.filter((r) => r.slice === slice).map((r) => r.ts);
    const votes = (events || []).filter((e) => e.type === 'verdict' && (e.data?.slice ?? 1) === slice);
    const runs = (gates || []).filter((g) => g.level !== 'fast' && (g.slice ?? 1) === slice).sort((a, b) => ms(a.ts) - ms(b.ts));
    [...ends, null].forEach((end, i) => {
      const [from, to] = [i ? ms(ends[i - 1]) : -Infinity, end ? ms(end) : Infinity];
      const last = (list) => list.filter((x) => ms(x.ts) > from && ms(x.ts) <= to).at(-1);
      const said = (id) => last(votes.filter((e) => e.stage === id))?.data.verdict;
      out.push({ slice, round: i + 1, gate: chipFor(last(runs)?.status), verifier: chipFor(said('verify')), critic: chipFor(said('critique'), { skipped: !crit || crit.status === 'skipped' }), ts: end });
    });
  }
  return out;
}

// ---- agents and the live line ----------------------------------------------------------------

/**
 * done (it stopped), ended (the run is not running), unknown (events but no start), else running while its last
 * event is under 10 minutes old, or under `timeoutMin` while a tool call is open; stale after that.
 */
export function agentState(agent, status, now, timeoutMin = 90) {
  if (agent.ended) return 'done';
  if (status !== 'running') return 'ended';
  if (!agent.started) return 'unknown';
  return ms(now) - ms(agent.last_seen) < (agent.open_tool ? timeoutMin * 60000 : TEN_MIN) ? 'running' : 'stale';
}

/** One row per named subagent, from the run's events. `usd` and `model_seen` are filled in by the caller. */
export function buildAgents(events, { status, now, timeoutMin = 90, slice = 1, stages = [] }) {
  const rows = new Map();
  const calls = [];
  const rej = rejects(events, stages);
  const verdicts = events.filter((e) => e.type === 'verdict');
  let stage = null;
  for (const e of events) {
    if (e.type === 'stage.start') stage = e.stage;
    if (!e.agent_id) {
      if (e.type === 'hook.PreToolUse' && /^(Agent|Task)$/.test(e.data?.tool)) calls.push(e.data.description || null);
      continue;
    }
    if (!rows.has(e.agent_id)) rows.set(e.agent_id, { agent_id: e.agent_id, agent: null, stage, started: null, ended: null, last_seen: e.ts, open_tool: false, tool: null, called: null });
    const a = rows.get(e.agent_id);
    if (e.agent) a.agent = e.agent;
    a.last_seen = e.ts;
    // A start after a stop reopens the agent. A resume has no new call, so it keeps what it was called for.
    if (e.type === 'hook.SubagentStart') Object.assign(a, { started: e.ts, ended: null, open_tool: false, tool: null, called: calls.shift() ?? a.called });
    else if (e.type === 'hook.SubagentStop') a.ended = e.ts;
    else if (/^hook\.(Pre|Post)ToolUse/.test(e.type)) {
      a.open_tool = e.type === 'hook.PreToolUse';
      a.tool = `${e.data?.tool || ''} ${e.data?.command || e.data?.file || ''}`.trim();
    }
  }
  // An agent's slice is the slice of the next verdict (the run keeps no event when a slice advances).
  return [...rows.values()].filter((a) => a.agent).map((a) => {
    const state = agentState(a, status, now, timeoutMin);
    const at = ms(a.started || a.last_seen);
    const next = verdicts.find((v) => ms(v.ts) >= at);
    const sl = next ? (next.data?.slice ?? 1) : slice;
    return {
      agent_id: a.agent_id, agent: a.agent, role: roleOf(a.agent), stage: a.stage, slice: sl,
      round: 1 + rej.filter((r) => r.slice === sl && ms(r.ts) < at).length,
      state, started: a.started, ended: a.ended, last_seen: a.last_seen,
      ms: a.started ? Math.max(0, ms(a.ended ?? a.last_seen) - at) : 0,
      status: state === 'running' ? a.tool || a.called : a.called,
      usd: null, model_seen: null,
    };
  });
}

const minutesSince = (ts, now) => Math.max(0, Math.floor((ms(now) - ms(ts)) / 60000));

function liveOf(agents, events, { status, stage, now }) {
  const on = status === 'running';
  if (!events.some((e) => e.type === 'hook.SubagentStart')) {
    const last = events.at(-1);
    return { text: on ? `${stage || 'run'} · last activity ${last ? minutesSince(last.ts, now) : 0} min ago` : null, running: 0, total: 0, stale: 0, mode: 'stage' };
  }
  // The current stage's agents, and any working or quiet one whatever its stage: a resumed agent keeps its first.
  // When none of the current stage's is one of those, only the others count.
  const busy = (a) => a.state === 'running' || a.state === 'stale';
  const own = agents.filter((a) => a.stage === stage);
  let scope = own;
  if (agents.some(busy)) scope = agents.filter(own.some(busy) ? (a) => a.stage === stage || busy(a) : busy);
  const of = (state) => scope.filter((a) => a.state === state);
  const [running, stale] = [of('running'), of('stale')];
  const group = (role) => { const n = scope.filter((a) => a.role === role).length; return n > 1 ? `${n} ${role}s` : role; };
  let text = 'no agent running';
  if (running.length) text = scope.length === 1 ? `${scope[0].role} running` : `${[...new Set(scope.map((a) => a.role))].map(group).join(' + ')}, ${running.length} running`;
  else if (stale.length) {
    const a = stale.reduce((x, y) => (ms(y.last_seen) > ms(x.last_seen) ? y : x));
    text = `${a.role}: no signal for ${minutesSince(a.last_seen, now)} min`;
  }
  return { text: on ? text : null, running: running.length, total: scope.length, stale: stale.length, mode: 'agents' };
}

// ---- the card --------------------------------------------------------------------------------

/**
 * The card and the parts the run drawer also needs. `f` is `{ run, events, approvals, gates, columns, cost,
 * status_line, cost_refresh, timeoutMin }`: `approvals` are gates/approval-*.json, `gates` the fast/full/deep files.
 */
export function cardParts(f, now) {
  const { run, events = [], approvals = [], gates = [], columns, cost = null, status_line = null, cost_refresh = null, timeoutMin = 90 } = f;
  const stages = run.stages || [];
  const slice = run.slice || 1;
  const { stage, column } = placeRun(run, columns);
  const agents = buildAgents(events, { status: run.status, now, timeoutMin, slice, stages });
  const rounds = roundsOf(events, stages, gates, slice);
  const open = approvals.find((g) => g.status === 'pending');
  const https = typeof run.pr === 'string' && run.pr.startsWith('https://');
  let needs = null;
  if (run.status === 'awaiting_human' && open) needs = { kind: 'gate', gate: open.name, artifact: open.artifact ?? null };
  else if (run.status === 'pr_open') needs = { kind: 'pr', url: https ? run.pr : null, command: !https && run.branch ? `git diff ${run.base_branch || 'main'}...${run.branch}` : null };
  else if (run.status === 'blocked' || run.status === 'failed') needs = { kind: 'blocked', reason: run.reason ?? null };
  const card = {
    id: run.id, title: titleOf(run.task), issue: run.issue ?? null, column, stage, status: run.status, slice, slices: run.slices || 1,
    round: roundOf(events, stages, slice), revision: events.filter((e) => e.type === 'stage.triggered').length || null,
    state: STATE[run.status] || 'waiting', live: liveOf(agents, events, { status: run.status, stage, now }),
    chips: rounds.map(({ ts, ...chips }) => chips), started: run.created, ended: run.status === 'done' ? (run.ended ?? run.updated ?? null) : null,
    needs, cost, cost_refresh, status_line,
    // Time the task was worked on or waiting on a person: agent time plus approval waits, so a pause (a usage limit,
    // a night) does not count. Wall time is `ended - started`.
    active_ms: unionMs(agents, [], now) + waitingMs(approvals, now),
  };
  return { card, rounds, agents };
}

export const buildCard = (f, now) => cardParts(f, now).card;
