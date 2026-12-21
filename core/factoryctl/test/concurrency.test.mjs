import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { handleHook } from '../lib/hook.mjs';
import { runInPrompt, spawnRun, noteSpawn, claimSpawn, runOfAgent, runOfPath, resolveRun } from '../lib/attribution.mjs';
import { setup, addRun, runPath } from './cost-fixtures.mjs';

const A = '20261201-100000-first-task';
const B = '20261201-100100-second-task';

/** A repo with two runs in flight and a worktree folder for each. */
function twoRuns(t) {
  const { root } = setup(t);
  for (const id of [A, B]) {
    addRun(root, { id, status: 'running' });
    fs.mkdirSync(path.join(root, '.factory', 'worktrees', id), { recursive: true });
  }
  fs.writeFileSync(path.join(root, '.factory', 'current'), `${A}\n`);
  // A real repository, so the hook finds the main root from inside a worktree folder.
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  return root;
}

const events = (root, id) => fs.readFileSync(runPath(root, id, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const hookEvents = (root, id) => events(root, id).filter((e) => e.type.startsWith('hook.'));
const fire = (root, event, payload) => handleHook(event, { cwd: root, session_id: 'S1', ...payload });

test('a prompt names its run with FACTORY_RUN= or --run, and only for a run that exists', (t) => {
  const root = twoRuns(t);
  assert.equal(runInPrompt(`FACTORY_RUN=${B}\nDo the work`), B);
  assert.equal(runInPrompt(`Use factoryctl gates --run ${A} then stop`), A);
  assert.equal(runInPrompt('no marker here'), null);
  assert.equal(runInPrompt(undefined), null);
  assert.equal(spawnRun(root, `FACTORY_RUN=${B}`), B);
  assert.equal(spawnRun(root, 'FACTORY_RUN=20990101-000000-nope'), null, 'an unknown run is ignored');
});

test('a path under a run worktree names that run, including its revert scratch folder', (t) => {
  const root = twoRuns(t);
  const wt = (id, ...rest) => path.join(root, '.factory', 'worktrees', id, ...rest);
  assert.equal(runOfPath(root, wt(B)), B);
  assert.equal(runOfPath(root, wt(B, 'src', 'a.mjs')), B);
  assert.equal(runOfPath(root, path.join(root, '.factory', 'worktrees', `${A}-revert`, 'x')), A);
  assert.equal(runOfPath(root, path.join(root, 'src', 'a.mjs')), null, 'the repo itself is no run');
  assert.equal(runOfPath(root, path.join(root, '.factory', 'worktrees', 'ghost', 'x')), null, 'an unknown folder is no run');
  assert.equal(runOfPath(root, ''), null);
});

test('hook events land on the run named by the worktree the agent works in', (t) => {
  const root = twoRuns(t);
  fire(root, 'PostToolUse', { tool_name: 'Edit', tool_input: { file_path: path.join(root, '.factory', 'worktrees', B, 'src', 'x.mjs') } });
  fire(root, 'PostToolUse', { tool_name: 'Bash', cwd: path.join(root, '.factory', 'worktrees', B), tool_input: { command: 'ls' } });
  fire(root, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.equal(hookEvents(root, B).length, 2, 'both worktree events went to B');
  assert.equal(hookEvents(root, A).length, 1, 'the event with no hint went to the current run, as before');
});

test('a factoryctl command with --run names its run, whatever is current', (t) => {
  const root = twoRuns(t);
  fire(root, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: `node factoryctl.mjs gates fast --run ${B}` } });
  fire(root, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: `echo --run ${B}` } });
  assert.equal(hookEvents(root, B).length, 1);
  assert.equal(hookEvents(root, A).length, 1, 'a command that is not factoryctl is not read for --run');
});

test('an agent started for a run keeps that run for all of its events', (t) => {
  const root = twoRuns(t);
  // The orchestrator starts two agents of the same type for different runs, B first.
  fire(root, 'PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'factory:factory-implementer', prompt: `FACTORY_RUN=${B}\nBuild it` } });
  fire(root, 'PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'factory:factory-implementer', prompt: `FACTORY_RUN=${A}\nBuild it` } });
  assert.deepEqual([hookEvents(root, B).length, hookEvents(root, A).length], [1, 1], 'each spawn call is recorded on its own run');

  // They start in order; their own events carry only the agent id.
  fire(root, 'SubagentStart', { agent_id: 'ag-1', agent_type: 'factory:factory-implementer' });
  fire(root, 'SubagentStart', { agent_id: 'ag-2', agent_type: 'factory:factory-implementer' });
  fire(root, 'PostToolUse', { agent_id: 'ag-2', agent_type: 'factory:factory-implementer', tool_name: 'Bash', tool_input: { command: 'ls' } });
  fire(root, 'PostToolUse', { agent_id: 'ag-1', agent_type: 'factory:factory-implementer', tool_name: 'Bash', tool_input: { command: 'ls' } });
  fire(root, 'PostToolUse', { agent_id: 'ag-1', agent_type: 'factory:factory-implementer', tool_name: 'Bash', tool_input: { command: 'pwd' } });

  assert.equal(runOfAgent(root, 'ag-1'), B);
  assert.equal(runOfAgent(root, 'ag-2'), A);
  const forAgent = (id, agent) => hookEvents(root, id).filter((e) => e.agent_id === agent && e.type === 'hook.PostToolUse').length;
  assert.deepEqual([forAgent(B, 'ag-1'), forAgent(A, 'ag-2'), forAgent(A, 'ag-1'), forAgent(B, 'ag-2')], [2, 1, 0, 0]);
});

test('spawns pair by agent type and session, and each spawn is claimed once', (t) => {
  const root = twoRuns(t);
  noteSpawn(root, { session: 'S1', type: 'factory:factory-verifier', prompt: `FACTORY_RUN=${B}` });
  noteSpawn(root, { session: 'S1', type: 'factory:factory-implementer', prompt: `FACTORY_RUN=${A}` });
  assert.equal(claimSpawn(root, { session: 'S1', type: 'factory-implementer', agentId: 'i1' }), A, 'the prefix of the type does not matter');
  assert.equal(claimSpawn(root, { session: 'S2', type: 'factory:factory-verifier', agentId: 'other' }), null, 'another session is not paired');
  assert.equal(claimSpawn(root, { session: 'S1', type: 'factory:factory-verifier', agentId: 'v1' }), B);
  assert.equal(claimSpawn(root, { session: 'S1', type: 'factory:factory-verifier', agentId: 'v2' }), null, 'a spawn is claimed once');
  assert.equal(claimSpawn(root, { session: 'S1', type: 'factory:factory-implementer', agentId: 'i1' }), A, 'asking again for the same agent gives the same answer');
  assert.equal(claimSpawn(root, { session: 'S1', type: 'x', agentId: '' }), null);
});

test('an unmapped agent falls back to its worktree, then to the current run', (t) => {
  const root = twoRuns(t);
  const inB = { agent_id: 'lone', tool_name: 'Bash', cwd: path.join(root, '.factory', 'worktrees', B), tool_input: { command: 'ls' } };
  fire(root, 'PostToolUse', inB);
  fire(root, 'PostToolUse', { agent_id: 'lone', tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.deepEqual([hookEvents(root, B).length, hookEvents(root, A).length], [1, 1]);
});

test('the resolver never throws on broken input and a missing marker file is fine', (t) => {
  const { root } = setup(t);
  assert.equal(resolveRun(root, 'PreToolUse', {}, {}), null);
  assert.equal(resolveRun(root, 'SubagentStart', { agent_id: 'x', agent_type: 'y' }, {}), null);
  fs.mkdirSync(path.join(root, '.factory'), { recursive: true });
  fs.writeFileSync(path.join(root, '.factory', 'agents.jsonl'), 'not json\n{"agent_id":"x"}\n');
  assert.equal(runOfAgent(root, 'x'), null, 'a line without a run is no answer');
  assert.equal(resolveRun(null, 'PreToolUse', null, null), null);
});

test('with one run and no hints every event still goes to the current run', (t) => {
  const { root } = setup(t);
  addRun(root, { id: A, status: 'running' });
  fs.writeFileSync(path.join(root, '.factory', 'current'), `${A}\n`);
  fire(root, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
  fire(root, 'PreToolUse', { tool_name: 'Agent', tool_input: { subagent_type: 'factory:factory-triager', prompt: 'Triage the task' } });
  assert.equal(hookEvents(root, A).length, 2);
});
