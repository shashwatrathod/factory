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

const loadBearing = (root) => fs.appendFileSync(file(root, '.factory/factory.yaml'), 'paths: { load_bearing: [src] }\n');
/** A factory whose test gate needs the change, so revert-check passes. */
function provable(t) {
  const root = factory(t);
  write(root, '.factory/factory.yaml', 'execution: { mode: host }\ngates: { commands: { types: "true", test: "test ! -f test/need.txt || test -f src/feature.txt" } }\n');
  return root;
}
const edit = (run) => {
  write(run.worktree, 'test/need.txt', 'x');
  write(run.worktree, 'src/feature.txt', 'done');
};
/** Fresh gates, revert-check and an ACCEPT from the verifier. */
function verify(root, run) {
  runGates(root, 'full', run, { echo: false });
  revertCheck(root, run);
  recordVerdict(root, run, 'verify', 'ACCEPT', 'ok');
}

test('B-27 the PR cannot end without a current ACCEPT after an accept', (t) => {
  const root = provable(t);
  const run = newRun(root);
  claim(root, run);
  for (const s of run.stages) if (['triage', 'architect', 'spec'].includes(s.id)) s.status = 'ok';
  runs.startStage(root, run, 'implement');
  edit(run);
  runGates(root, 'full', run, { echo: false });
  runs.endStage(root, run, 'implement');
  runs.startStage(root, run, 'verify');
  verify(root, run);
  runs.endStage(root, run, 'verify');
  run.pr = 'local:x';
  assert.equal(runs.nextAction(root, run).stage, 'pr');
  assert.equal(stage(run, 'critique').status, 'skipped');

  loadBearing(root);
  runs.acceptPolicy(root, run);
  assert.equal(stage(run, 'critique').status, 'pending', 'a skipped critique is looked at again');
  runs.startStage(root, run, 'pr');
  assert.throws(() => runs.endStage(root, run, 'pr'), /verify has not accepted the change/);
  runs.startStage(root, run, 'verify');
  verify(root, run);
  runs.endStage(root, run, 'verify');
  assert.throws(() => runs.endStage(root, run, 'pr'), /critique has not accepted the change/);
  assert.equal(runs.nextAction(root, run).stage, 'critique');
  runs.startStage(root, run, 'critique');
  recordVerdict(root, run, 'critique', 'ACCEPT', 'ok');
  runs.endStage(root, run, 'critique');
  write(run.worktree, 'src/later.txt', 'x');
  assert.throws(() => runs.endStage(root, run, 'pr'), /files changed after verify accepted them/);
  fs.rmSync(path.join(run.worktree, 'src/later.txt'));
  runs.endStage(root, run, 'pr');
  assert.equal(stage(run, 'pr').status, 'ok');
});

test('B-27 a rebuilt run can still be revised, with a critic only when load-bearing', (t) => {
  for (const critical of [false, true]) {
    const root = provable(t);
    if (critical) loadBearing(root);
    const run = newRun(root);
    claim(root, run);
    // As `revise --pr` rebuilds it: every earlier stage done, no verdict on record.
    for (const s of run.stages) if (!s.trigger) s.status = 'ok';
    run.pr = 'https://example.invalid/pr/1';
    runs.trigger(root, run, 'changes_requested');
    runs.startStage(root, run, 'revise');
    edit(run);
    verify(root, run);
    if (critical) {
      assert.throws(() => runs.endStage(root, run, 'revise'), /critique has not accepted the revised change/);
      recordVerdict(root, run, 'critique', 'ACCEPT', 'ok');
    }
    runs.endStage(root, run, 'revise');
    assert.equal(stage(run, 'revise').status, 'ok');
  }
});

test('B-28 an unreadable config does not silence a human decision', (t) => {
  for (const config of ['tier: [', 'tier: nonsense\n', 'gates: 5\n']) {
    const root = factory(t);
    const run = newRun(root);
    write(root, '.factory/factory.yaml', config);
    const hook = (command) => handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command } });
    const commands = ['run policy accept', 'gate decide spec approve', 'run retry', 'run set approved_paths=a',
      `gate --run ${run.id} decide spec approve`, `run --run ${run.id} retry`, `run --run=${run.id} set approved_paths=a`];
    for (const command of commands) {
      const res = hook(`node /p/factoryctl.mjs ${command}`);
      assert.equal(JSON.parse(res.stdout).hookSpecificOutput.permissionDecision, 'ask', `${config}: ${command}`);
    }
    assert.match(hook('git commit -m "x\n\nCo-Authored-By: Claude <a@b>"').stderr, /attributed to the human only/);
    run.unattended = true;
    runs.saveRun(root, run);
    for (const command of commands) assert.equal(hook(`node /p/factoryctl.mjs ${command}`).code, 2, `${config}: ${command}`);
  }
});

/** Like `provable`, with a test gate that edits the charter (and may accept it) once, while it runs. */
function midway(t, { accept }) {
  const root = factory(t);
  const script = [`[ -f '${root}/go' ] || exit 0`, `rm '${root}/go'`, `cd '${root}'`, `echo '# changed' >> .factory/CHARTER.md`,
    ...(accept ? [`node '${BIN}' run policy accept >/dev/null`] : [])].join('\n');
  write(root, 'midway.sh', `${script}\n`);
  write(root, '.factory/factory.yaml', `execution: { mode: host }\ngates: { commands: { types: "true", test: "sh '${root}/midway.sh'" } }\n`);
  return root;
}
const gateFiles = (root, run) => fs.readdirSync(path.join(runs.runDir(root, run.id), 'gates')).sort();

test('B-27 nothing is recorded by work that an accept or a change overtook', (t) => {
  for (const accept of [true, false]) {
    const refused = accept ? /accepted while this was under way/ : /policy changed since this run started/;

    const root = midway(t, { accept });
    const run = verified(root);
    write(root, 'go', '');
    const before = gateFiles(root, run);
    assert.throws(() => runGates(root, 'full', run, { echo: false }), (e) => e.exitCode === 2 && refused.test(e.message));
    const after = runs.loadRun(root, run.id);
    assert.deepEqual(gateFiles(root, run), before);
    if (accept) assert.deepEqual([after.gate, stage(after, 'verify').verdict, stage(after, 'verify').status], [null, null, 'pending']);

    const second = midway(t, { accept });
    const other = newRun(second);
    claim(second, other);
    write(other.worktree, 'test/need.txt', 'x');
    write(other.worktree, 'src/feature.txt', 'done');
    write(second, 'go', '');
    assert.throws(() => revertCheck(second, other), refused);
    assert.equal(runs.loadRun(second, other.id).revert_check ?? null, null);
  }
});

test('B-27 a reviewer started before an accept cannot record its verdict', (t) => {
  for (const [started, reviewed] of [['verify', 'verify'], ['critique', 'critique'], ['revise', 'verify']]) {
    const root = factory(t);
    const run = newRun(root);
    claim(root, run);
    runs.startStage(root, run, started);
    const held = runs.loadRun(root, run.id);
    change(root, '.factory/CHARTER.md');
    runs.acceptPolicy(root, runs.loadRun(root, run.id));
    assert.throws(() => recordVerdict(root, held, reviewed, 'REJECT', ''), /accepted while this was under way/, started);
    assert.throws(() => recordVerdict(root, runs.loadRun(root, run.id), reviewed, 'REJECT', ''), /accepted while this was under way/, started);
    assert.equal(stage(runs.loadRun(root, run.id), reviewed).verdict, null);
    const again = runs.loadRun(root, run.id);
    runs.startStage(root, again, started);
    recordVerdict(root, again, reviewed, 'REJECT', 'seen under the new policy');
    assert.equal(stage(runs.loadRun(root, run.id), reviewed).verdict.verdict, 'REJECT');
  }
});

test('B-26 a finished run does not block gates', (t) => {
  for (const status of ['pr_open', 'done']) {
    const root = factory(t);
    const run = verified(root);
    run.status = status;
    runs.saveRun(root, run);
    change(root, '.factory/CHARTER.md');
    const before = state(root, run);
    assert.equal(runGates(root, 'full', run, { echo: false }).status, 'GREEN', status);
    assert.match(cli(root, 'gates', 'fast').out, /FACTORY_GATES: level=fast status=GREEN/);
    assert.equal(state(root, run)[0], before[0]);
    assert.equal(state(root, run)[2], before[2], 'nothing recorded under a policy the run never had');
    assert.throws(() => runs.startStage(root, run, 'implement'), /policy changed/);
  }
});

test('B-27 accept gives the reviewers their rounds back', (t) => {
  const root = factory(t);
  const run = verified(root);
  change(root, '.factory/CHARTER.md');
  runs.acceptPolicy(root, run);
  for (const id of ['verify', 'critique']) assert.equal(stage(run, id).iterations, 0, id);
  assert.equal(stage(run, 'implement').iterations, 1);
});

test('B-25 status says when a parked run waits for a policy decision', (t) => {
  const root = factory(t);
  const run = newRun(root);
  cli(root, 'run', 'park');
  change(root, '.factory/CHARTER.md');
  const line = () => cli(root, 'status').out.split('\n').find((l) => l.includes(run.id));
  assert.match(line(), new RegExp(`policy changed \\(\\.factory/CHARTER\\.md\\): review it, then run policy accept --run ${run.id}`));
  assert.equal(cli(root, 'run', 'policy', 'accept').code, 0);
  assert.doesNotMatch(line(), /policy changed|undefined/);
  assert.equal(runs.loadRun(root, run.id).status, 'running');
});

test('B-27 after an accept during revise, a later verify stage records and the run finishes', (t) => {
  const root = provable(t);
  const run = verified(root);
  for (const s of run.stages) if (['triage', 'architect', 'spec', 'pr'].includes(s.id)) s.status = 'ok';
  run.pr = 'local:x';
  runs.saveRun(root, run);
  runs.trigger(root, run, 'changes_requested');
  runs.startStage(root, run, 'revise');
  change(root, '.factory/CHARTER.md');
  runs.acceptPolicy(root, run);
  assert.throws(() => recordVerdict(root, run, 'verify', 'REJECT', ''), /Start the revise stage again/);
  assert.equal(runs.nextAction(root, run).stage, 'verify');
  runs.startStage(root, run, 'verify');
  edit(run);
  verify(root, run);
  runs.endStage(root, run, 'verify');
  assert.equal(runs.nextAction(root, run).stage, 'revise');
  runs.endStage(root, run, 'revise');
  assert.deepEqual([stage(run, 'pr').status, stage(run, 'revise').status], ['ok', 'ok']);
  assert.equal(runs.nextAction(root, run).action, 'done');
});

/**
 * Follows `run next` as the orchestrator does, through a revision, and has the human accept a policy change once:
 * while `at` is running (then the stage is left, or `continued` by whoever was already at work) or just after it.
 */
function walk(root, at, when) {
  let run = runs.newRun(root, { task: 'feature', arch: true });
  write(runs.runDir(root, run.id), 'arch/ARCHITECTURE.md', 'design');
  write(runs.runDir(root, run.id), 'spec/SPEC.md', 'spec');
  let accepted = false;
  let revised = false;
  let round = 0;
  const accept = () => {
    accepted = true;
    change(root, '.factory/CHARTER.md');
    runs.acceptPolicy(root, run);
  };
  const review = (id) => {
    runGates(root, 'full', run, { echo: false });
    if (id === 'verify') revertCheck(root, run);
    recordVerdict(root, run, id, 'ACCEPT', 'ok');
  };
  const work = {
    implement: () => { edit(run); runGates(root, 'full', run, { echo: false }); },
    verify: () => review('verify'),
    critique: () => review('critique'),
    pr: () => { run.pr = 'local:x'; runs.saveRun(root, run); },
    revise: () => {
      write(run.worktree, 'src/feature.txt', `revised ${++round}`);
      review('verify');
      review('critique');
    },
  };
  for (let step = 0; step < 40; step++) {
    const next = runs.nextAction(root, run);
    if (next.action === 'await_gate') { runs.decideGate(root, run.id, next.gate, 'approve'); continue; }
    if (next.action === 'done' && !revised) { revised = true; runs.trigger(root, run, 'changes_requested'); continue; }
    if (next.action === 'done') return { run, accepted };
    assert.equal(next.action, 'stage', JSON.stringify(next));
    const id = next.stage;
    if (id === 'implement') claim(root, run);
    runs.startStage(root, run, id);
    const now = !accepted && id === at;
    if (now && when !== 'done') {
      accept();
      if (when === 'left') continue;
    }
    try {
      work[id]?.();
      runs.endStage(root, run, id);
    } catch (e) {
      // Only work that was under way at the accept may be refused.
      assert.ok(now && when === 'continued', `${at} ${when}, at ${id}: ${e.message}`);
      continue;
    }
    if (now && when === 'done') accept();
  }
  assert.fail(`${at} ${when}: stuck, next is ${JSON.stringify(runs.nextAction(root, run))}`);
}

test('B-27 an accept at any stage leaves the run able to finish', (t) => {
  for (const at of ['triage', 'architect', 'spec', 'implement', 'verify', 'critique', 'pr', 'revise']) {
    for (const when of ['left', 'continued', 'done']) {
      const root = provable(t);
      loadBearing(root);
      const { run, accepted } = walk(root, at, when);
      assert.ok(accepted, `${at} ${when}`);
      for (const id of ['verify', 'critique', 'pr', 'revise']) assert.equal(stage(run, id).status, 'ok', `${at} ${when}: ${id}`);
    }
  }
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
