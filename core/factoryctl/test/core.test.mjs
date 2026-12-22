import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadConfig } from '../lib/config.mjs';
import * as runs from '../lib/run.mjs';
import { guardCommand, guardPath, handleHook, aiTrailer } from '../lib/hook.mjs';
import { runGates, revertCheck, recordVerdict } from '../lib/quality.mjs';
import { claim, reviseLocal } from '../lib/claim.mjs';
import { markdown } from '../dashboard/markdown.js';
import { agentRows, detail } from '../lib/dashboard.mjs';
import * as init from '../lib/init.mjs';
import { createServer, confined } from '../lib/dashboard.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
const write = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};

/** A git repo whose gates are trivial shell commands run on the host. */
function repo(t, yaml = '') {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'factory-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  write(root, '.factory/factory.yaml', `execution: { mode: host }\ngates: { commands: { types: "true", test: "test ! -f test/need.txt || test -f src/feature.txt" } }\n${yaml}`);
  write(root, '.gitignore', '.factory/runs/\n.factory/worktrees/\n.factory/current\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'init');
  return root;
}

const pass = (root, run, id) => {
  runs.startStage(root, run, id);
  return runs.endStage(root, run, id);
};

test('config merges overrides and keeps default stages', (t) => {
  const root = repo(t, 'tier: oss\npipeline:\n  - { id: triage, skill: triage }\n  - { id: architect, skill: architect, enabled: false }\n');
  const cfg = loadConfig(root);
  assert.equal(cfg.tier, 'oss');
  assert.deepEqual(cfg.pipeline.map((s) => s.id), ['triage', 'architect', 'spec', 'implement', 'verify', 'critique', 'pr', 'revise']);
  assert.equal(cfg.pipeline[1].enabled, false);
});

test('a custom stage keeps its place', (t) => {
  const root = repo(t, 'pipeline:\n  - { id: spec, skill: spec }\n  - { id: threat-model, skill: threat-model }\n');
  const ids = loadConfig(root).pipeline.map((s) => s.id);
  assert.equal(ids[ids.indexOf('spec') + 1], 'threat-model');
});

for (const [name, yaml] of [
  ['disabled pr', 'pipeline: [{ id: pr, enabled: false }]'],
  ['removed human PR gate', 'pipeline: [{ id: pr, gate: auto }]'],
  ['unknown condition', 'pipeline: [{ id: spec, when: "vibes" }]'],
]) {
  test(`config rejects ${name}`, (t) => {
    assert.throws(() => loadConfig(repo(t, yaml)), /invalid factory config/);
  });
}

test('a small change skips the gates up to implement', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'small fix' });
  assert.equal(runs.nextAction(root, run).stage, 'triage');
  pass(root, run, 'triage');
  runs.startStage(root, run, 'architect');
  assert.throws(() => runs.endStage(root, run, 'architect'), /record the decision/);
  run.arch_needed = false;
  runs.endStage(root, run, 'architect');
  write(runs.runDir(root, run.id), 'spec/SPEC.md', 'spec');
  pass(root, run, 'spec');
  assert.equal(runs.nextAction(root, run).stage, 'implement');
});

test('architecture waits for a human, and a rejection sends it back', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'new api', arch: true });
  pass(root, run, 'triage');
  write(runs.runDir(root, run.id), 'arch/ARCHITECTURE.md', 'design');
  assert.equal(pass(root, run, 'architect').status, 'awaiting_human');
  assert.equal(runs.nextAction(root, run).action, 'await_gate');
  runs.decideGate(root, run.id, 'architect', 'reject', { comment: 'use a queue' });
  const again = runs.nextAction(root, run);
  assert.equal(again.stage, 'architect');
  assert.equal(again.feedback, 'use a queue');
  pass(root, run, 'architect');
  runs.decideGate(root, run.id, 'architect', 'approve');
  assert.throws(() => runs.decideGate(root, run.id, 'architect', 'reject'), /already approved/);
  assert.equal(runs.nextAction(root, run).stage, 'spec');
});

test('implement, verify and the PR are enforced in order', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'feature', arch: false });
  pass(root, run, 'triage');
  pass(root, run, 'architect');
  write(runs.runDir(root, run.id), 'spec/SPEC.md', 'spec');
  pass(root, run, 'spec');
  claim(root, run);
  runs.startStage(root, run, 'implement');
  assert.throws(() => runs.endStage(root, run, 'implement'), /not GREEN/);
  write(run.worktree, 'test/need.txt', 'x');
  assert.equal(runGates(root, 'full', run, { echo: false }).status, 'RED');
  write(run.worktree, 'src/feature.txt', 'done');
  const green = runGates(root, 'full', run, { echo: false });
  assert.match(green.line, /^FACTORY_GATES: level=full status=GREEN passed=2 failed=0 failing=none skipped=lint,build misconfigured=none exec=host$/);
  runs.endStage(root, run, 'implement');

  runs.startStage(root, run, 'verify');
  assert.throws(() => recordVerdict(root, run, 'verify', 'ACCEPT', ''), /revert-check/);
  assert.equal(revertCheck(root, run).result, 'PASS');
  recordVerdict(root, run, 'verify', 'ACCEPT', 'ok');
  runs.endStage(root, run, 'verify');

  assert.equal(runs.nextAction(root, run).stage, 'pr');
  runs.startStage(root, run, 'pr');
  assert.throws(() => runs.endStage(root, run, 'pr'), /record the PR/);
  run.pr = 'local:factory/x';
  runs.endStage(root, run, 'pr');
  assert.deepEqual(runs.nextAction(root, run).action, 'done');
  assert.equal(run.status, 'pr_open');
});

test('revert-check fails a test that passes without the change', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'hollow test', arch: false });
  claim(root, run);
  write(run.worktree, 'test/hollow.txt', 'x');
  write(run.worktree, 'src/feature.txt', 'done');
  assert.equal(revertCheck(root, run).result, 'FAIL');
});

test('repeated rejection blocks the run', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'loop', arch: false });
  for (let i = 0; i < 2; i++) {
    runs.startStage(root, run, 'verify');
    runs.endStage(root, run, 'verify', { status: 'fail' });
    assert.equal(run.status, 'running');
  }
  runs.startStage(root, run, 'verify');
  runs.endStage(root, run, 'verify', { status: 'fail' });
  assert.equal(run.status, 'blocked');
});

test('a missing required command is MISCONFIGURED and blocks the run', (t) => {
  const root = repo(t);
  write(root, '.factory/factory.yaml', 'execution: { mode: host }\ngates: { commands: { types: "true" } }\n');
  const run = runs.newRun(root, { task: 'x' });
  assert.equal(runGates(root, 'full', run, { echo: false }).status, 'MISCONFIGURED');
  assert.equal(runs.loadRun(root, run.id).status, 'blocked');
});

test('a full review queue refuses new work', (t) => {
  const root = repo(t, 'limits: { review_queue_max: 0 }');
  assert.match(runs.checkStop(root, null, { sync: false })[0], /review_queue_full/);
});

test('the guard blocks merges, force pushes and edits to human-owned files', (t) => {
  const root = repo(t);
  for (const command of ['gh pr merge 3', 'cd x && gh pr ready 3', 'git push --force origin feature', 'git push origin main',
    'git push', 'git merge factory/1', 'echo hi > docs/factory/CHARTER.md', "sed -i '' s/a/b/ .factory/factory.yaml",
    'echo {} > .factory/runs/a/gates/approval-spec.json']) {
    assert.ok(guardCommand(command, { cwd: root }), command);
  }
  for (const command of ['git push -u origin factory/12', 'gh pr create --draft', 'cat docs/factory/CHARTER.md', 'git status']) {
    assert.equal(guardCommand(command, { cwd: root }), null, command);
  }
  assert.ok(guardPath(path.join(root, 'docs/factory/CHARTER.md'), root));
});

test('hooks answer in each harness format and stay silent outside factory repos', (t) => {
  const root = repo(t);
  const claude = handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command: 'gh pr merge 1' } });
  assert.equal(claude.code, 2);
  const ag = handleHook('PreToolUse', { workspacePaths: [root], toolCall: { name: 'run_command', args: { CommandLine: 'gh pr merge 1' } } }, 'antigravity');
  assert.equal(JSON.parse(ag.stdout).decision, 'deny');
  const ask = handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command: 'node "/p/bin/factoryctl.mjs" gate decide spec approve' } });
  assert.equal(JSON.parse(ask.stdout).hookSpecificOutput.permissionDecision, 'ask');
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'bare-'));
  t.after(() => fs.rmSync(bare, { recursive: true, force: true }));
  assert.equal(handleHook('PreToolUse', { cwd: bare, tool_name: 'Bash', tool_input: { command: 'gh pr merge 1' } }).code, 0);
});

test('init writes once and changes nothing the second time', (t) => {
  const root = repo(t);
  fs.rmSync(path.join(root, '.factory'), { recursive: true });
  write(root, 'package.json', '{"scripts":{"test":"node --test"}}');
  write(root, 'CLAUDE.md', 'mine\n');
  const first = init.write(root, { purpose: 'x', protected_paths: ['migrations/**'], mode: 'team' });
  assert.ok(first.created.includes('.factory/factory.yaml'));
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), 'mine\n@AGENTS.md\n');
  assert.deepEqual(loadConfig(root).paths.protected, ['migrations/**']);
  const second = init.write(root, { purpose: 'x', protected_paths: ['migrations/**'], mode: 'team' });
  assert.deepEqual([second.created, second.updated, second.proposed], [[], [], []]);
});

test('dashboard requires its token and confines artifacts to the run', async (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'x', arch: true });
  runs.requestGate(root, run, 'spec');
  const { server, token } = createServer(root);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/api/runs`)).status, 401);
  const headers = { 'x-factory-token': token };
  assert.equal((await (await fetch(`${base}/api/runs`, { headers })).json()).runs.length, 1);
  assert.equal((await fetch(`${base}/api/runs/${run.id}/artifact?path=../../factory.yaml`, { headers })).status, 404);
  assert.equal(confined(runs.runDir(root, run.id), '/etc/hosts'), null);
  const url = `${base}/api/gates/${run.id}/spec`;
  assert.equal((await fetch(url, { method: 'POST', body: '{"decision":"approve"}' })).status, 401);
  const ok = await fetch(url, { method: 'POST', headers, body: '{"decision":"approve","comment":"yes"}' });
  assert.equal((await ok.json()).gate.by, 'dashboard');
  assert.equal(runs.readGate(root, run.id, 'spec').status, 'approved');
});

test('a blocked run moves only through retry, and human decisions are never silent', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'x', arch: false });
  runs.blockRun(root, run, 'max_iterations_exceeded');
  assert.throws(() => runs.startStage(root, run, 'implement'), /blocked/);
  assert.equal(runs.retry(root, run).status, 'running');

  const hook = (command) => handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command } });
  for (const command of ['F=/p/factoryctl.mjs; node "$F" gate decide spec approve', 'node factoryctl.mjs run retry', 'node factoryctl.mjs run set approved_paths=a']) {
    assert.match(hook(command).stdout, /"ask"/, command);
  }
  run.unattended = true;
  runs.saveRun(root, run);
  assert.equal(hook('node factoryctl.mjs gate decide spec approve').code, 2);
});

test('the guard allows reading and copying from human-owned files', (t) => {
  const root = repo(t);
  for (const command of ['cat docs/factory/CHARTER.md 2>/dev/null', 'cat .factory/factory.yaml 2>&1', 'grep -c x docs/factory/CHARTER.md > /tmp/n',
    'cp docs/factory/CHARTER.md /tmp/copy', 'ls docs/factory/CHARTER.md >/dev/null 2>&1']) {
    assert.equal(guardCommand(command, { cwd: root }), null, command);
  }
  for (const command of ['cp /tmp/x docs/factory/CHARTER.md', 'cat x >> .factory/factory.yaml', 'rm docs/factory/CHARTER.md', 'mv .factory/factory.yaml /tmp/y']) {
    assert.ok(guardCommand(command, { cwd: root }), command);
  }
  assert.ok(guardPath(path.join(root, '.factory/worktrees/r1/docs/factory/CHARTER.md'), root));
});

/** A run that has passed implement once, with a claimed worktree. */
function implemented(t) {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'feature', arch: false });
  claim(root, run);
  runs.startStage(root, run, 'implement');
  write(run.worktree, 'test/need.txt', 'x');
  write(run.worktree, 'src/feature.txt', 'done');
  runGates(root, 'full', run, { echo: false });
  return { root, run };
}

test('gate results and verdicts do not survive an edit', (t) => {
  const { root, run } = implemented(t);
  git(run.worktree, 'add', '-A');
  git(run.worktree, 'commit', '-qm', 'work');
  runs.endStage(root, run, 'implement');
  runs.startStage(root, run, 'verify');
  revertCheck(root, run);
  write(run.worktree, 'src/feature.txt', 'changed');
  assert.throws(() => recordVerdict(root, run, 'verify', 'ACCEPT', ''), /files changed/);
});

test('a rejected change needs fresh gates', (t) => {
  const { root, run } = implemented(t);
  runs.endStage(root, run, 'implement');
  runs.startStage(root, run, 'verify');
  runs.endStage(root, run, 'verify', { status: 'fail' });
  runs.startStage(root, run, 'implement');
  assert.throws(() => runs.endStage(root, run, 'implement'), /not GREEN/);
});

test('a change to the charter cannot pass implement', (t) => {
  const { root, run } = implemented(t);
  write(run.worktree, 'docs/factory/CHARTER.md', 'anything goes');
  runGates(root, 'full', run, { echo: false });
  assert.throws(() => runs.endStage(root, run, 'implement'), /human-owned/);
});

test('a local branch can be revised, and leaves the queue once merged', (t) => {
  const { root, run } = implemented(t);
  git(run.worktree, 'add', '-A');
  git(run.worktree, 'commit', '-qm', 'work');
  Object.assign(run, { pr: `local:${run.branch}`, status: 'pr_open' });
  runs.saveRun(root, run);
  runs.syncRuns(root);
  assert.equal(runs.loadRun(root, run.id).status, 'pr_open');
  assert.equal(reviseLocal(root, run.id).status, 'running');
  const again = runs.loadRun(root, run.id);
  again.status = 'pr_open';
  runs.saveRun(root, again);
  git(root, 'merge', '-q', '--no-edit', run.branch);
  runs.syncRuns(root);
  assert.equal(runs.loadRun(root, run.id).reason, 'merged');
});

test('wrapped Markdown lines stay in their paragraph or list item', () => {
  assert.equal(markdown('one\ntwo\n\n- first\n  wrapped\n- second'), '<p>one two</p>\n<ul>\n<li>first wrapped</li>\n<li>second</li>\n</ul>');
  assert.ok(!markdown('<script>x</script>').includes('<script>'));
});

test('stage start copies the templates into the run', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'feature', arch: true });
  runs.startStage(root, run, 'architect');
  assert.ok(fs.existsSync(path.join(runs.runDir(root, run.id), 'templates', 'approach-template.md')));
});

test('an ADR approved at the gate is committed as accepted', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'feature', arch: true });
  write(runs.runDir(root, run.id), 'arch/ADR.md', '# ADR\n\n## Status\n\nProposed\n\n## Context\n\nkeep me\n');
  runs.requestGate(root, run, 'architect');
  runs.decideGate(root, run.id, 'architect', 'approve');
  run.arch_needed = true;
  claim(root, run);
  const adr = fs.readFileSync(path.join(run.worktree, run.adr), 'utf8');
  assert.match(adr, /## Status\n\nAccepted: approved by a human/);
  assert.ok(!adr.includes('Proposed') && adr.includes('keep me'));
});

test('unnamed helper agents are not listed, and a finished agent records its model', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'feature', arch: false });
  const transcript = path.join(root, 'session.jsonl');
  write(root, 'session/subagents/agent-a1.jsonl', '{"message":{"model":"claude-test-1"}}\n');
  const send = (event, extra) => handleHook(event, { cwd: root, transcript_path: transcript, ...extra });
  send('SubagentStart', { agent_id: 'a1', agent_type: 'factory:factory-critic' });
  send('SubagentStop', { agent_id: 'a1', agent_type: 'factory:factory-critic' });
  send('SubagentStop', { agent_id: 'helper' });
  const log = fs.readFileSync(path.join(runs.runDir(root, run.id), 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const rows = agentRows(log);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].model, 'claude-test-1');
});

test('a finished agent records the model of its last message, not its first', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'feature', arch: false });
  const line = (model, extra = '') => JSON.stringify({ type: 'assistant', message: { model, content: [{ type: 'text', text: extra }] } });
  write(root, 'session/subagents/agent-a1.jsonl', [
    line('claude-first-1', 'the prompt mentions "model":"claude-prompt-9"'),
    line('claude-last-2'),
    line('<synthetic>'),
    '{"type":"assistant","message":{"model":"claude-half',
  ].join('\n') + '\n');
  const send = (event, extra) => handleHook(event, { cwd: root, transcript_path: path.join(root, 'session.jsonl'), ...extra });
  send('SubagentStart', { agent_id: 'a1', agent_type: 'factory:factory-critic' });
  send('SubagentStop', { agent_id: 'a1', agent_type: 'factory:factory-critic' });
  const log = fs.readFileSync(path.join(runs.runDir(root, run.id), 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(agentRows(log)[0].model, 'claude-last-2');
});

test('a commit or PR text with a Claude trailer is refused unless git.ai_trailers is allow', (t) => {
  const msg = 'git commit -q -m "Add the thing\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"';
  const footer = 'gh pr create --title x --body "text\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"';
  const session = "git commit -m 'x\nClaude-Session: https://claude.ai/code/session_1'";
  for (const c of [msg, footer, session]) assert.equal(aiTrailer(c), true, c);
  for (const c of ['git commit -m "Add the thing"', 'git log --format=%B | grep -ci "co-authored-by: claude"', 'gh pr create --title x --body-file body.md', 'git commit -m "Co-Authored-By: Dana <d@example.com>"', 'echo "Co-Authored-By: Claude"']) assert.equal(aiTrailer(c), false, c);
  const ask = (root, command) => handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command } });
  const blocking = repo(t);
  assert.match(ask(blocking, msg).stderr + ask(blocking, msg).stdout, /attributed to the human only/);
  assert.equal(ask(blocking, 'git commit -q -m "Add the thing"').code, 0);
  const allowing = repo(t, 'git: { ai_trailers: allow }\n');
  assert.doesNotMatch(ask(allowing, msg).stderr + ask(allowing, msg).stdout, /attributed to the human only/);
  assert.throws(() => loadConfig(repo(t, 'git: { ai_trailers: maybe }\n')), /git.ai_trailers must be one of block, allow/);
});

test('run details keep agents and verdicts older than the event window', (t) => {
  const root = repo(t);
  const run = runs.newRun(root, { task: 'feature', arch: false });
  runs.addEvent(root, run.id, 'hook.SubagentStart', {}, { agent: 'factory:factory-triager', agent_id: 'a1' });
  runs.addEvent(root, run.id, 'verdict', { verdict: 'ACCEPT', findings: 'old' }, { stage: 'verify' });
  for (let i = 0; i < 400; i++) runs.addEvent(root, run.id, 'noise');
  const d = detail(root, run.id);
  assert.equal(d.events.length, 300);
  assert.equal(d.agents.length, 1);
  assert.equal(d.history.length, 1);
});

test('the diff limit counts each slice from where the previous one ended', (t) => {
  const root = repo(t, 'limits: { max_diff_lines: 8 }\n');
  const run = runs.newRun(root, { task: 'feature', arch: false });
  pass(root, run, 'triage');
  pass(root, run, 'architect');
  write(runs.runDir(root, run.id), 'spec/SPEC.md', 'spec');
  pass(root, run, 'spec');
  claim(root, run);
  run.slices = 2;
  const lines = (n) => Array.from({ length: n }, (_, i) => `line ${i}`).join('\n') + '\n';
  runs.startStage(root, run, 'implement');
  write(run.worktree, 'test/need.txt', 'x');
  write(run.worktree, 'src/feature.txt', lines(6));
  assert.equal(runGates(root, 'full', run, { echo: false }).status, 'GREEN');
  runs.endStage(root, run, 'implement');
  runs.startStage(root, run, 'verify');
  assert.equal(revertCheck(root, run).result, 'PASS');
  recordVerdict(root, run, 'verify', 'ACCEPT', 'ok');
  runs.endStage(root, run, 'verify');
  git(run.worktree, 'add', '-A');
  git(run.worktree, 'commit', '-qm', 'slice 1');

  assert.equal(runs.nextAction(root, run).stage, 'implement');
  assert.equal(run.slice, 2);
  write(run.worktree, 'src/second.txt', lines(6));
  git(run.worktree, 'add', '-A'); // the count sees tracked and staged files, as it always did
  assert.equal(runs.diffLines(run, loadConfig(root)), 6);
  assert.equal(runGates(root, 'full', run, { echo: false }).status, 'GREEN');
  runs.endStage(root, run, 'implement'); // 12 lines in all, 6 in this slice, limit 8

  write(run.worktree, 'src/third.txt', lines(6));
  git(run.worktree, 'add', '-A');
  assert.equal(runs.diffLines(run, loadConfig(root)), 12);
  runGates(root, 'full', run, { echo: false });
  assert.throws(() => runs.endStage(root, run, 'implement'), /over limits.max_diff_lines=8/);
});
