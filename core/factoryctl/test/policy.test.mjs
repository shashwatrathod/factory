// A run keeps the policy it started with; a change stops it until a human accepts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as init from '../lib/init.mjs';
import * as runs from '../lib/run.mjs';
import { guardCommand, guardPath, handleHook } from '../lib/hook.mjs';
import { runGates, revertCheck, recordVerdict } from '../lib/quality.mjs';
import { claim } from '../lib/claim.mjs';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '../bin/factoryctl.mjs');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
const file = (root, rel) => path.join(root, rel);
const read = (root, rel) => fs.readFileSync(file(root, rel), 'utf8');
const write = (root, rel, text) => {
  fs.mkdirSync(path.dirname(file(root, rel)), { recursive: true });
  fs.writeFileSync(file(root, rel), text);
};
const cli = (root, ...args) => {
  const res = spawnSync(process.execPath, [BIN, ...args], { cwd: root, encoding: 'utf8' });
  return { code: res.status, out: res.stdout.trim(), err: res.stderr.trim() };
};

/** A factory in one of the three layouts and modes, with host gates that pass. */
function factory(t, kind = 'private') {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'policy-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  write(root, 'README.md', 'x\n');
  if (kind === 'legacy') {
    write(root, '.factory/factory.yaml', 'execution: { mode: host }\ngates: { commands: { types: "true", test: "true" } }\n');
    write(root, 'docs/factory/CHARTER.md', '# Charter\n');
    write(root, '.gitignore', '.factory/runs/\n.factory/worktrees/\n.factory/current\n');
  } else init.write(root, { purpose: 'x', execution_mode: 'host', commands: { types: 'true', test: 'true' }, mode: kind });
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'init');
  return root;
}
const charterOf = (kind) => (kind === 'legacy' ? 'docs/factory/CHARTER.md' : '.factory/CHARTER.md');
const change = (root, rel) => fs.appendFileSync(file(root, rel), '\n# changed\n');
const newRun = (root) => runs.newRun(root, { task: 'feature', arch: false });
const refusal = (root, run, paths) =>
  `policy changed since this run started: ${paths}; review the change (the copy from the start is in ${runs.runDir(root, run.id)}/policy/), then a human runs: factoryctl run policy accept`;
const state = (root, run) => ['run.json', 'events.jsonl'].map((f) => fs.readFileSync(path.join(runs.runDir(root, run.id), f), 'utf8'))
  .concat(fs.readdirSync(path.join(runs.runDir(root, run.id), 'gates')).sort().join());

test('B-24 run keeps a copy of the policy', (t) => {
  for (const kind of ['private', 'team', 'legacy']) {
    const root = factory(t, kind);
    const run = newRun(root);
    const dir = runs.runDir(root, run.id);
    assert.equal(read(dir, 'policy/CHARTER.md'), read(root, charterOf(kind)), kind);
    assert.equal(read(dir, 'policy/factory.yaml'), read(root, '.factory/factory.yaml'), kind);
  }
});

test('B-25 changed policy refuses gates, verdicts and stages', (t) => {
  for (const kind of ['private', 'team', 'legacy']) {
    const root = factory(t, kind);
    const run = newRun(root);
    claim(root, run);
    const charter = charterOf(kind);
    const commands = [
      () => runGates(root, 'full', run, { echo: false }),
      () => runGates(root, 'fast', run, { echo: false }),
      () => revertCheck(root, run),
      () => recordVerdict(root, run, 'verify', 'REJECT', ''),
      ...['implement', 'revise', 'verify', 'critique', 'pr'].flatMap((id) => [
        () => runs.startStage(root, run, id),
        () => runs.endStage(root, run, id),
        () => runs.endStage(root, run, id, { status: 'fail' }),
      ]),
    ];
    const refused = (paths) => {
      const before = state(root, run);
      for (const command of commands) assert.throws(command, (e) => e.exitCode === 2 && e.message === refusal(root, run, paths), `${kind}: ${command}`);
      assert.deepEqual(state(root, run), before, kind);
    };
    const original = read(root, charter);
    change(root, charter);
    refused(charter);
    change(root, '.factory/factory.yaml');
    refused(`${charter}, .factory/factory.yaml`);
    write(root, charter, original);
    refused('.factory/factory.yaml');
    const res = cli(root, 'gates', 'full', '--run', run.id);
    assert.deepEqual([res.code, res.out], [2, ''], 'no FACTORY_GATES line');
    write(root, '.factory/factory.yaml', read(runs.runDir(root, run.id), 'policy/factory.yaml'));
    assert.equal(runGates(root, 'full', run, { echo: false }).status, 'GREEN', 'restoring the bytes lets it proceed');

    fs.rmSync(file(root, charter));
    refused(charter);
    write(root, charter, original);
    fs.rmSync(path.join(runs.runDir(root, run.id), 'policy/CHARTER.md'));
    refused(charter);
  }
});

test('B-26 early stages and old runs are unaffected', (t) => {
  const root = factory(t);
  const run = newRun(root);
  change(root, '.factory/CHARTER.md');
  for (const id of ['triage', 'architect', 'spec']) {
    runs.startStage(root, run, id);
    runs.endStage(root, run, id, { status: id === 'spec' ? 'skipped' : 'ok' });
  }
  for (const args of [['run', 'show'], ['run', 'next'], ['status']]) assert.equal(cli(root, ...args).code, 0, args.join(' '));
  assert.equal(runGates(root, 'full', null, { echo: false }).status, 'GREEN');

  // A run made before this change has no record and no copy.
  delete run.policy;
  runs.saveRun(root, run);
  fs.rmSync(path.join(runs.runDir(root, run.id), 'policy'), { recursive: true });
  runs.startStage(root, run, 'implement');
  assert.equal(runGates(root, 'full', run, { echo: false }).status, 'GREEN');
});

/** A run that has passed implement, verify and critique. */
function verified(root) {
  const run = newRun(root);
  claim(root, run);
  runs.startStage(root, run, 'implement');
  runGates(root, 'full', run, { echo: false });
  runs.endStage(root, run, 'implement');
  revertCheck(root, run);
  for (const id of ['verify', 'critique']) {
    runs.startStage(root, run, id);
    recordVerdict(root, run, id, 'ACCEPT', 'ok');
    runs.endStage(root, run, id);
  }
  return runs.loadRun(root, run.id);
}
const stage = (run, id) => run.stages.find((s) => s.id === id);

test('B-27 accept updates the copy and clears evidence', (t) => {
  const root = factory(t);
  const other = verified(root);
  const run = verified(root);
  const same = cli(root, 'run', 'policy', 'accept', '--run', run.id);
  assert.deepEqual([same.code, same.out], [0, 'policy unchanged']);
  assert.deepEqual(runs.loadRun(root, run.id), run);

  change(root, '.factory/CHARTER.md');
  change(root, '.factory/factory.yaml');
  const res = cli(root, 'run', 'policy', 'accept', '--run', run.id);
  assert.deepEqual([res.code, res.out], [0, 'policy accepted: .factory/CHARTER.md, .factory/factory.yaml']);
  const after = runs.loadRun(root, run.id);
  assert.equal(read(runs.runDir(root, run.id), 'policy/CHARTER.md'), read(root, '.factory/CHARTER.md'));
  assert.equal(read(runs.runDir(root, run.id), 'policy/factory.yaml'), read(root, '.factory/factory.yaml'));
  assert.deepEqual([after.gate, after.revert_check], [null, null]);
  for (const id of ['verify', 'critique']) assert.deepEqual([stage(after, id).status, stage(after, id).verdict], ['pending', null], id);
  assert.equal(stage(after, 'implement').status, 'ok');
  assert.equal(runGates(root, 'full', after, { echo: false }).status, 'GREEN');
  const events = read(runs.runDir(root, run.id), 'events.jsonl').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(events.find((e) => e.type === 'policy.accepted').data.files, ['.factory/CHARTER.md', '.factory/factory.yaml']);

  // The other run keeps its evidence and its own copy, so it still refuses.
  assert.equal(stage(runs.loadRun(root, other.id), 'verify').verdict.verdict, 'ACCEPT');
  assert.throws(() => runs.startStage(root, runs.loadRun(root, other.id), 'pr'), /policy changed/);
});

test('B-28 accept needs a human', (t) => {
  const root = factory(t);
  const run = newRun(root);
  const hook = (command) => handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command } });
  for (const command of ['node /p/factoryctl.mjs run policy accept', `node /p/factoryctl.mjs run policy accept --run ${run.id}`, `node /p/factoryctl.mjs run --run ${run.id} policy accept`]) {
    const out = JSON.parse(hook(command).stdout).hookSpecificOutput;
    assert.deepEqual([out.permissionDecision, out.permissionDecisionReason], ['ask', 'factory: confirm that YOU accept the changed charter or config'], command);
  }
  run.unattended = true;
  runs.saveRun(root, run);
  const denied = hook('node /p/factoryctl.mjs run policy accept');
  assert.deepEqual([denied.code, denied.stderr], [2, 'factory: an unattended run cannot make a decision that belongs to a human']);

  // The copy is run state: only factoryctl writes it.
  const copy = `.factory/runs/${run.id}/policy`;
  assert.equal(guardPath(file(root, `${copy}/CHARTER.md`), root), 'run state is changed only through factoryctl');
  for (const command of [`echo x > ${copy}/factory.yaml`, `cp /tmp/CHARTER.md ${copy}/`, `cp /tmp/CHARTER.md ${copy}`, `rm -rf ${copy}`]) {
    assert.equal(guardCommand(command, { cwd: root }), 'run state is changed only through factoryctl', command);
  }
  assert.equal(guardCommand(`cat ${copy}/CHARTER.md`, { cwd: root }), null);
});

test('B-29 accept refuses a missing file', (t) => {
  for (const rel of ['.factory/CHARTER.md', '.factory/factory.yaml']) {
    const root = factory(t);
    const run = verified(root);
    fs.rmSync(file(root, rel));
    const before = state(root, run);
    const res = cli(root, 'run', 'policy', 'accept');
    assert.deepEqual([res.code, res.err], [2, `cannot accept: ${file(root, rel)} is missing`]);
    assert.deepEqual(state(root, run), before);
  }
});
