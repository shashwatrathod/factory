import fs from 'node:fs';
import path from 'node:path';
import { FactoryError, git, sh, slugify, writeFile } from './util.mjs';
import { addEvent, listRuns, loadRun, newRun, readGate, runDir, saveRun, setCurrent, trigger } from './run.mjs';

function addAdr(root, run, worktree) {
  const adr = path.join(runDir(root, run.id), 'arch', 'ADR.md');
  if (!run.arch_needed || !fs.existsSync(adr)) return;
  const dir = path.join(worktree, 'docs', 'factory', 'decisions');
  fs.mkdirSync(dir, { recursive: true });
  const taken = fs.readdirSync(dir).map((f) => Number(f.match(/^ADR-(\d+)/)?.[1] || 0));
  const n = String(Math.max(0, ...taken) + 1).padStart(4, '0');
  const rel = path.join('docs', 'factory', 'decisions', `ADR-${n}-${slugify(run.task)}.md`);
  const gate = readGate(root, run.id, 'architect');
  let text = fs.readFileSync(adr, 'utf8');
  if (gate?.status === 'approved') {
    const status = `## Status\n\nAccepted: approved by a human on ${gate.decided.slice(0, 10)}.\n\n`;
    text = text.replace(/^## Status[ \t]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, () => status);
  }
  fs.writeFileSync(path.join(worktree, rel), text);
  git(worktree, ['add', rel]);
  git(worktree, ['commit', '-m', `docs: record architecture decision ADR-${n}`]);
  run.adr = rel;
}

/**
 * Claims the work and creates the worktree. For issues the branch name is deterministic
 * and the claim commit is unique, so only the first non-forced push can win.
 */
export function claim(root, run) {
  if (run.worktree && fs.existsSync(run.worktree)) return run;
  if (!run.base) throw new FactoryError('the repository needs at least one commit');
  const branch = run.issue ? `factory/${run.issue}` : `factory/${run.id}`;
  const worktree = path.join(root, '.factory', 'worktrees', run.id);
  if (git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { allowFail: true }))
    throw new FactoryError(`branch ${branch} already exists; another run claimed this work`, 3);
  git(root, ['worktree', 'add', '-b', branch, worktree, run.base]);

  const remote = (git(root, ['remote'], { allowFail: true }) || '').split('\n').includes('origin');
  if (run.issue) {
    git(worktree, ['commit', '--allow-empty', '-m', `factory: claim #${run.issue} (${run.id})`]);
    if (remote && git(worktree, ['push', '-u', 'origin', branch], { allowFail: true }) === null) {
      git(root, ['worktree', 'remove', '--force', worktree], { allowFail: true });
      git(root, ['branch', '-D', branch], { allowFail: true });
      throw new FactoryError(`could not push ${branch}: another run holds the claim, or the push failed`, 3);
    }
    run.base = git(worktree, ['rev-parse', 'HEAD']);
  }
  addAdr(root, run, worktree);
  if (run.adr) run.base = git(worktree, ['rev-parse', 'HEAD']);
  run.branch = branch;
  run.worktree = worktree;
  saveRun(root, run);
  addEvent(root, run.id, 'claimed', { branch, worktree });
  return run;
}

/**
 * Finds the run behind a PR, or rebuilds one on a fresh clone (CI, another machine),
 * then queues the revise stage.
 */
export function revisePr(root, number, { unattended = false } = {}) {
  const res = sh('gh', ['pr', 'view', String(number), '--json', 'url,title,body,headRefName,baseRefName,isCrossRepository'], { cwd: root });
  if (res.status !== 0) throw new FactoryError(`cannot read PR ${number}: ${res.stderr?.trim() || res.error?.message}`);
  const pr = JSON.parse(res.stdout);
  if (pr.isCrossRepository || !pr.headRefName.startsWith('factory/'))
    throw new FactoryError('only factory/ branches in this repository can be revised');

  let run = listRuns(root).find((r) => r.pr === pr.url);
  if (run) setCurrent(root, run.id);
  else {
    run = newRun(root, { task: pr.title, unattended });
    git(root, ['fetch', 'origin', pr.baseRefName, pr.headRefName]);
    const worktree = path.join(root, '.factory', 'worktrees', run.id);
    git(root, ['worktree', 'add', '-B', pr.headRefName, worktree, `origin/${pr.headRefName}`]);
    Object.assign(run, {
      pr: pr.url,
      branch: pr.headRefName,
      worktree,
      base: git(worktree, ['merge-base', 'HEAD', `origin/${pr.baseRefName}`]),
    });
    for (const stage of run.stages) if (!stage.trigger) stage.status = 'ok';
    const spec = pr.body?.match(/<!-- factory-spec:begin -->([\s\S]*?)<!-- factory-spec:end -->/)?.[1];
    if (spec) writeFile(path.join(runDir(root, run.id), 'spec', 'SPEC.md'), spec.trim() + '\n');
    saveRun(root, run);
    addEvent(root, run.id, 'run.adopted', { pr: pr.url });
  }
  return trigger(root, run, 'changes_requested');
}

/** Queues the revise stage for a run whose "PR" is a local branch. */
export function reviseLocal(root, id) {
  const run = loadRun(root, id);
  if (!run.pr?.startsWith('local:')) throw new FactoryError('this run has no local branch to revise; use revise --pr <number>');
  if (!run.worktree || !fs.existsSync(run.worktree)) throw new FactoryError(`the worktree for ${id} is gone`);
  setCurrent(root, run.id);
  return trigger(root, run, 'changes_requested');
}
