// Which run does a hook event belong to? With one run at a time the answer is the global "current" run. With several
// runs in flight under one orchestrator it has to come from the event itself. Sources, strongest first:
//   1. an explicit `--run <id>` in a factoryctl command,
//   2. the agent's own id, mapped to a run when the agent was started (see noteSpawn and claimSpawn),
//   3. a path under `.factory/worktrees/<id>/` (the agent's working folder or a file it touches),
//   4. nothing: the caller falls back to the current run, as before.
// Everything here is best effort. It never throws: a failure means "no answer", and the caller keeps today's behaviour.
import fs from 'node:fs';
import path from 'node:path';
import { now } from './util.mjs';

const ID = '[\\w.-]+';
const MARKER = new RegExp(`FACTORY_RUN=(${ID})`);
const RUN_FLAG = new RegExp(`--run[ =](${ID})`);
const WORKTREE = new RegExp(`\\.factory/worktrees/(${ID}?)(?:-revert)?(?:/|$)`);

const filesOf = (root) => ({
  spawns: path.join(root, '.factory', 'spawns.jsonl'),
  agents: path.join(root, '.factory', 'agents.jsonl'),
});
// `factory:factory-implementer` and `factory-implementer` name the same agent.
const bare = (type) => (typeof type === 'string' && type ? type.split(':').pop() : null);
const exists = (root, id) => !!id && fs.existsSync(path.join(root, '.factory', 'runs', id, 'run.json'));

function lines(file) {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch {
    return [];
  }
}

// One short append per line, so two hooks running at once cannot damage each other's lines.
function append(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + '\n');
}

/** The run id an Agent tool call is for, taken from its prompt (`FACTORY_RUN=<id>` or `--run <id>`), or null. */
export function runInPrompt(prompt) {
  if (typeof prompt !== 'string') return null;
  return prompt.match(MARKER)?.[1] ?? prompt.match(RUN_FLAG)?.[1] ?? null;
}

/** The existing run an Agent tool call's prompt names, or null (no marker, or a run that does not exist). */
export function spawnRun(root, prompt) {
  const run = runInPrompt(prompt);
  return exists(root, run) ? run : null;
}

/**
 * The orchestrator is about to start an agent for a run: remember it until the agent's own start event arrives.
 * `type` is the agent type named in the call (it matches the start event's `agent_type`).
 */
export function noteSpawn(root, { session, type, prompt }) {
  try {
    const run = runInPrompt(prompt);
    if (!exists(root, run)) return null;
    append(filesOf(root).spawns, { ts: now(), session: session || null, type: bare(type), run });
    return run;
  } catch {
    return null;
  }
}

/**
 * An agent started: pair it with the oldest unclaimed spawn of the same type in the same session, and record
 * `agent_id -> run`. Returns the run id, or null when no spawn waits (an agent the orchestrator started without a marker).
 */
export function claimSpawn(root, { session, type, agentId }) {
  try {
    if (!agentId) return null;
    const f = filesOf(root);
    const known = lines(f.agents).find((a) => a.agent_id === agentId);
    if (known) return known.run;
    const claimed = new Set(lines(f.agents).map((a) => a.spawn).filter(Boolean));
    const waiting = lines(f.spawns).filter((s) => !claimed.has(s.ts + s.run) && (s.session ?? null) === (session ?? null) && (s.type ?? null) === bare(type));
    const spawn = waiting[0];
    if (!spawn) return null;
    append(f.agents, { ts: now(), agent_id: agentId, run: spawn.run, spawn: spawn.ts + spawn.run });
    return spawn.run;
  } catch {
    return null;
  }
}

/** The run an agent id was mapped to, or null. */
export function runOfAgent(root, agentId) {
  try {
    return agentId ? lines(filesOf(root).agents).find((a) => a.agent_id === agentId)?.run ?? null : null;
  } catch {
    return null;
  }
}

/** The run named by a path under `.factory/worktrees/<id>/`, or null. */
export function runOfPath(root, p) {
  if (typeof p !== 'string' || !p) return null;
  const rel = path.isAbsolute(p) ? path.relative(root, p) : p;
  const id = rel.split(path.sep).join('/').match(WORKTREE)?.[1];
  return exists(root, id) ? id : null;
}

/**
 * The run an event belongs to, or null (the caller then uses the current run). `payload` is the hook payload;
 * `parts` is what the hook already extracted from it: `{ command, file, cwd }`.
 */
export function resolveRun(root, event, payload, parts) {
  try {
    const { command, file, cwd } = parts || {};
    payload = payload || {};
    if (command && /factoryctl/.test(command)) {
      const flagged = command.match(RUN_FLAG)?.[1];
      if (exists(root, flagged)) return flagged;
    }
    const agentId = payload.agent_id;
    if (event === 'SubagentStart') {
      const claimed = claimSpawn(root, { session: payload.session_id, type: payload.agent_type, agentId });
      if (claimed) return claimed;
    }
    const mapped = runOfAgent(root, agentId);
    if (mapped && exists(root, mapped)) return mapped;
    return runOfPath(root, file) || runOfPath(root, cwd) || null;
  } catch {
    return null;
  }
}
