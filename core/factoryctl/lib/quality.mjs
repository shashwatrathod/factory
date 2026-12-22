import fs from 'node:fs';
import path from 'node:path';
import { FactoryError, git, writeJson, now } from './util.mjs';
import { loadConfig } from './config.mjs';
import {
  addEvent, blockRun, changedFiles, changedPolicy, checkPolicy, fingerprint, isFinished, refuseOvertakenReview,
  reloadForEvidence, runDir, saveRun,
} from './run.mjs';
import { execute, executionMode, isTestFile } from './sandbox.mjs';
import { ignoreRuntime } from './layout.mjs';

export const workdirOf = (root, run) => (run?.worktree && fs.existsSync(run.worktree) ? run.worktree : root);

export function verdictLine(r) {
  const list = (a) => (a.length ? a.join(',') : 'none');
  return `FACTORY_GATES: level=${r.level} status=${r.status} passed=${r.passed.length} failed=${r.failed.length} ` +
    `failing=${list(r.failed)} skipped=${list(r.skipped)} misconfigured=${list(r.misconfigured)} exec=${r.exec}`;
}

/** Runs the quality gates for a level. Fails closed: anything required that cannot run is MISCONFIGURED. */
export function runGates(root, level, run = null, { echo = true } = {}) {
  // A finished run does not stop the gates: they run, but nothing is recorded under a policy it never had.
  const detached = !!run && isFinished(run) && changedPolicy(root, run).length > 0;
  if (run && !detached) checkPolicy(root, run);
  const cfg = loadConfig(root);
  if (!['fast', 'full', 'deep'].includes(level)) throw new FactoryError('level must be fast, full or deep');
  const workdir = workdirOf(root, run);
  const mode = executionMode(cfg);
  const result = { level, passed: [], failed: [], skipped: [], misconfigured: [], exec: mode, ts: now() };

  for (const name of cfg.gates[level]) {
    const command = cfg.gates.commands?.[name];
    const required = cfg.gates.required.includes(name);
    if (!command) (required ? result.misconfigured : result.skipped).push(name);
    else if (mode === 'unavailable') result.misconfigured.push(name);
    else {
      if (echo) console.log(`--- gate ${name}: ${command}`);
      let code;
      try {
        code = execute(root, cfg, command, { workdir, mode, runId: run?.id, logName: `gate-${name}`, echo }).code;
      } catch (e) {
        if (echo) console.log(e.message);
        result.misconfigured.push(name);
        continue;
      }
      // 126 and 127 mean the command itself could not run.
      (code === 0 ? result.passed : code === 126 || code === 127 ? result.misconfigured : result.failed).push(name);
    }
  }
  // A required gate absent from this level is fine at "fast", but not at "full" or "deep".
  if (level !== 'fast') {
    for (const name of cfg.gates.required) if (!cfg.gates[level].includes(name)) result.misconfigured.push(name);
  }
  if (!result.passed.length && !result.failed.length && !result.misconfigured.length) result.misconfigured.push('no-gates');
  result.status = result.misconfigured.length ? 'MISCONFIGURED' : result.failed.length ? 'RED' : 'GREEN';
  result.line = verdictLine(result);

  if (run && !detached) {
    reloadForEvidence(root, run);
    const dir = path.join(runDir(root, run.id), 'gates');
    const n = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith(`${level}-`)).length + 1 : 1;
    const during = run.stages.find((s) => s.status === 'running')?.id;
    writeJson(path.join(dir, `${level}-${n}.json`), { ...result, stage: during, slice: run.slice });
    addEvent(root, run.id, 'gates.result', { line: result.line, status: result.status }, { stage: during });
    if (level !== 'fast') run.gate = { status: result.status, level, line: result.line, tree: fingerprint(root, run) };
    saveRun(root, run);

    const stage = run.stages.find((s) => s.status === 'running');
    if (result.status === 'MISCONFIGURED' && cfg.stop_conditions.includes('gate_misconfigured')) {
      blockRun(root, run, `gate_misconfigured: ${result.misconfigured.join(', ')}${mode === 'unavailable' ? ' (Docker unavailable)' : ''}`);
    } else if (result.status === 'RED' && (stage?.id === 'implement' || stage?.id === 'revise') && level !== 'fast') {
      stage.red += 1;
      saveRun(root, run);
      const max = stage.loop?.max_iterations ?? 4;
      if (stage.red >= max && cfg.stop_conditions.includes('max_iterations_exceeded'))
        blockRun(root, run, `max_iterations_exceeded: gates RED ${stage.red} times in implement`);
    }
  }
  return result;
}

/**
 * Proves the new tests depend on the change: check out the base commit, overlay only the
 * changed test files, and run the test gate. It must fail there.
 */
export function revertCheck(root, run) {
  checkPolicy(root, run);
  const cfg = loadConfig(root);
  if (!run.worktree) throw new FactoryError('this run has no worktree yet');
  const changed = changedFiles(root, run);
  const tests = changed.filter((f) => isTestFile(f, cfg) && fs.existsSync(path.join(run.worktree, f)));
  const code = changed.filter((f) => !isTestFile(f, cfg));
  const done = (result, detail) => {
    reloadForEvidence(root, run);
    run.revert_check = { result, detail, tests, ts: now(), tree: fingerprint(root, run) };
    saveRun(root, run);
    addEvent(root, run.id, 'revert_check', run.revert_check);
    return run.revert_check;
  };
  if (!tests.length) return done(code.length ? 'FAIL' : 'N/A', code.length ? 'code changed but no test file changed' : 'no changes');
  const command = cfg.gates.commands?.test;
  const mode = executionMode(cfg);
  if (!command || mode === 'unavailable') return done('MISCONFIGURED', 'no test command or Docker unavailable');

  const scratch = path.join(root, '.factory', 'worktrees', `${run.id}-revert`);
  git(root, ['worktree', 'remove', '--force', scratch], { allowFail: true });
  ignoreRuntime(root, 'worktrees');
  git(root, ['worktree', 'add', '--detach', scratch, run.base]);
  try {
    for (const f of tests) {
      fs.mkdirSync(path.dirname(path.join(scratch, f)), { recursive: true });
      fs.copyFileSync(path.join(run.worktree, f), path.join(scratch, f));
    }
    const res = execute(root, cfg, command, { workdir: scratch, mode, runId: run.id, logName: 'revert-check', echo: false });
    if (res.code === 126 || res.code === 127) return done('MISCONFIGURED', `test command exited ${res.code}`);
    return res.code === 0
      ? done('FAIL', 'tests still pass without the change, so they do not test it')
      : done('PASS', `tests fail without the change (exit ${res.code})`);
  } finally {
    git(root, ['worktree', 'remove', '--force', scratch], { allowFail: true });
  }
}

export function recordVerdict(root, run, stageId, verdict, findings) {
  reloadForEvidence(root, run);
  refuseOvertakenReview(run, stageId);
  const stage = run.stages.find((s) => s.id === stageId);
  if (!stage) throw new FactoryError(`unknown stage ${stageId}`);
  if (!['ACCEPT', 'REJECT'].includes(verdict)) throw new FactoryError('verdict must be ACCEPT or REJECT');
  const tree = fingerprint(root, run);
  if (verdict === 'ACCEPT' && stageId === 'verify') {
    if (run.gate?.status !== 'GREEN') throw new FactoryError('cannot ACCEPT while the last full gate run is not GREEN', 2);
    if (run.revert_check?.result !== 'PASS' && run.revert_check?.result !== 'N/A')
      throw new FactoryError('cannot ACCEPT without a passing revert-check', 2);
    if ((run.gate.tree ?? null) !== tree || (run.revert_check.tree ?? null) !== tree)
      throw new FactoryError('cannot ACCEPT: files changed after the gates or the revert-check; run both again', 2);
  }
  stage.verdict = { verdict, findings, ts: now(), tree };
  writeJson(path.join(runDir(root, run.id), `${stageId}.json`), stage.verdict);
  saveRun(root, run);
  addEvent(root, run.id, 'verdict', { verdict, findings, slice: run.slice }, { stage: stageId });
  return stage.verdict;
}
