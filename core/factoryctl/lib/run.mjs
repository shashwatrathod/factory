import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { assetDir, FactoryError, git, sh, now, readJson, writeJson, writeFile, slugify, matchAny } from './util.mjs';
import { loadConfig, TIERS } from './config.mjs';
import { HUMAN_OWNED, ignoreRuntime, policyFiles } from './layout.mjs';
import { copyPolicy, liveFiles, policyChanges, requireUnchangedPolicy } from './policy.mjs';

export const runsDir = (root) => path.join(root, '.factory', 'runs');
export const runDir = (root, id) => path.join(runsDir(root), id);
const currentFile = (root) => path.join(root, '.factory', 'current');

export function currentId(root) {
  try {
    return fs.readFileSync(currentFile(root), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

export function loadRun(root, id = currentId(root)) {
  if (!id) throw new FactoryError('no current run; pass --run <id>');
  if (!/^[\w.-]+$/.test(id)) throw new FactoryError(`bad run id: ${id}`);
  const run = readJson(path.join(runDir(root, id), 'run.json'));
  if (!run) throw new FactoryError(`run not found: ${id}`);
  return run;
}

export function saveRun(root, run) {
  run.updated = now();
  writeJson(path.join(runDir(root, run.id), 'run.json'), run);
  return run;
}

export const listRuns = (root) => {
  if (!fs.existsSync(runsDir(root))) return [];
  return fs.readdirSync(runsDir(root))
    .filter((id) => !id.startsWith('.')) // the folder's own .gitignore
    .map((id) => readJson(path.join(runDir(root, id), 'run.json')))
    .filter(Boolean)
    .sort((a, b) => b.created.localeCompare(a.created));
};

export function addEvent(root, id, type, data = {}, extra = {}) {
  const dir = runDir(root, id);
  if (!fs.existsSync(dir)) return;
  fs.appendFileSync(path.join(dir, 'events.jsonl'), JSON.stringify({ ts: now(), run: id, type, ...extra, data }) + '\n');
}

export function newRun(root, { task, issue, unattended = false, arch }) {
  const cfg = loadConfig(root);
  if (issue && !task) {
    const res = sh('gh', ['issue', 'view', String(issue), '--json', 'title,labels'], { cwd: root });
    if (res.status !== 0) throw new FactoryError(`cannot read issue #${issue}: ${res.stderr?.trim() || res.error?.message}`);
    const data = JSON.parse(res.stdout);
    task = data.title;
    var labels = data.labels.map((l) => l.name);
  }
  if (!task) throw new FactoryError('a task or --issue is required');

  const existing = issue && listRuns(root).find((r) => r.issue === Number(issue) && !['done', 'failed'].includes(r.status));
  if (existing) throw new FactoryError(`issue #${issue} already has run ${existing.id} (${existing.status}); resume it instead`);

  const stamp = now().replace(/[-:]/g, '').slice(0, 15).replace('T', '-');
  let id = `${stamp}-${issue ? `issue-${issue}` : slugify(task, 32)}`;
  for (let n = 2; fs.existsSync(runDir(root, id)); n++) id = `${id.replace(/-\d$/, '')}-${n}`;

  const run = {
    id,
    task,
    issue: issue ? Number(issue) : null,
    labels: labels || [],
    status: 'running',
    reason: null,
    unattended,
    arch_override: arch ?? null,
    arch_needed: arch ?? null,
    base: git(root, ['rev-parse', 'HEAD'], { allowFail: true }),
    base_branch: git(root, ['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true }),
    branch: null,
    worktree: null,
    pr: null,
    slices: 1,
    slice: 1,
    created: now(),
    stages: cfg.pipeline.map((s) => ({ ...s, status: 'pending', iterations: 0, red: 0, verdict: null })),
  };
  ignoreRuntime(root, 'runs');
  for (const sub of ['arch', 'spec', 'logs', 'gates']) fs.mkdirSync(path.join(runDir(root, id), sub), { recursive: true });
  run.policy = copyPolicy(root, runDir(root, id));
  saveRun(root, run);
  writeFile(currentFile(root), id + '\n');
  addEvent(root, id, 'run.created', { task, issue: run.issue, unattended });
  return run;
}

export function setCurrent(root, id) {
  loadRun(root, id);
  writeFile(currentFile(root), id + '\n');
}

const stageOf = (run, id) => {
  const s = run.stages.find((x) => x.id === id);
  if (!s) throw new FactoryError(`unknown stage ${id}; stages: ${run.stages.map((x) => x.id).join(', ')}`);
  return s;
};

export function changedFiles(root, run) {
  if (!run.worktree || !fs.existsSync(run.worktree)) return [];
  const tracked = git(run.worktree, ['diff', '--name-only', '--no-renames', run.base], { allowFail: true }) || '';
  const untracked = git(run.worktree, ['ls-files', '--others', '--exclude-standard'], { allowFail: true }) || '';
  return [...new Set([...tracked.split('\n'), ...untracked.split('\n')].filter(Boolean))];
}

/**
 * Identifies the state of the changed files, so gate results and verdicts cannot outlive an edit.
 * Committing the same content does not change it.
 */
export function fingerprint(root, run) {
  if (!run.worktree || !fs.existsSync(run.worktree)) return null;
  const hash = crypto.createHash('sha256');
  for (const file of changedFiles(root, run).sort()) {
    const full = path.join(run.worktree, file);
    hash.update(`${file}\0`);
    hash.update(fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full) : 'deleted');
  }
  return hash.digest('hex');
}

export function diffLines(run, cfg) {
  if (!run.worktree || !fs.existsSync(run.worktree)) return 0;
  const exclude = [...cfg.paths.tests, ...cfg.paths.generated, 'docs/factory/decisions/**', '.factory/decisions/**'];
  // Each slice is counted from where the previous slice ended, so a run of several small slices is not stopped by their sum.
  const out = git(run.worktree, ['diff', '--numstat', run.slice_base || run.base], { allowFail: true }) || '';
  return out.split('\n').filter(Boolean).reduce((sum, line) => {
    const [add, del, file] = line.split('\t');
    return matchAny(file, exclude) ? sum : sum + (Number(add) || 0) + (Number(del) || 0);
  }, 0);
}

export function evalCondition(cond, { root, run, cfg }) {
  if (!cond || cond === 'always') return true;
  if (cond === 'arch_needed') return run.arch_needed === true;
  if (cond === 'load_bearing_touched') return changedFiles(root, run).some((f) => matchAny(f, cfg.paths.load_bearing));
  if (cond.startsWith('tier>=')) return TIERS.indexOf(cfg.tier) >= TIERS.indexOf(cond.slice(6));
  if (cond.startsWith('issue_label:')) return run.labels.includes(cond.slice('issue_label:'.length));
  return false;
}

function needsHuman(stage, ctx) {
  if (stage.gate === 'human') return true;
  if (stage.gate?.human_if) return stage.gate.human_if.some((c) => evalCondition(c, ctx));
  return false;
}

export const gateFile = (root, id, name) => path.join(runDir(root, id), 'gates', `approval-${name}.json`);

const ARTIFACTS = { architect: 'arch/ARCHITECTURE.md', spec: 'spec/SPEC.md' };

/** The document a stage must write and its gate names. Only the architecture one can be HTML; `cfg` is read for it. */
const artifactOf = (cfg, name) => (name === 'architect' && cfg.documents.format === 'html' ? 'arch/ARCHITECTURE.html' : ARTIFACTS[name] || null);

/** The files each stage writes, per `documents.format`. */
const OUTPUTS = {
  markdown: { architect: ['arch/ARCHITECTURE.md', 'arch/ADR.md'], spec: ['spec/SPEC.md'] },
  'markdown+html': { architect: ['arch/ARCHITECTURE.md', 'arch/ADR.md', 'arch/ARCHITECTURE.html', 'arch/ADR.html'], spec: ['spec/SPEC.md', 'spec/SPEC.html'] },
  html: { architect: ['arch/ARCHITECTURE.html', 'arch/ADR.md', 'arch/ADR.html'], spec: ['spec/SPEC.md', 'spec/SPEC.html'] },
};

/**
 * Why the architecture gate may not open in `html` format: a Markdown design beside the HTML could be read as the
 * design although nobody is asked to approve it.
 */
function leftOver(root, run, cfg) {
  if (cfg.documents.format !== 'html' || !fs.existsSync(path.join(runDir(root, run.id), ARTIFACTS.architect))) return null;
  return `${ARTIFACTS.architect} also exists, but documents.format is html: carry anything still current into arch/ARCHITECTURE.html, then delete ${ARTIFACTS.architect}`;
}

/**
 * `documents` for a stage action; absent with the default settings. After the architect stage, `design` names the
 * approved architecture document, which stays the design when the format changes.
 */
function documentsOf(root, run, cfg, id) {
  const { format, locations } = cfg.documents;
  const gate = id === 'architect' ? null : readGate(root, run.id, 'architect');
  const design = gate?.status === 'approved' ? gate.artifact : null;
  if (format === 'markdown' && !locations.length && !design?.endsWith('.html')) return {};
  const outputs = OUTPUTS[format][id];
  return { documents: { format, locations, ...(outputs && { outputs }), ...(design && { design }) } };
}

export function requestGate(root, run, name, artifact = artifactOf(name === 'architect' ? loadConfig(root) : null, name)) {
  const refused = name === 'architect' && leftOver(root, run, loadConfig(root));
  if (refused) throw new FactoryError(refused);
  const gate = { name, status: 'pending', artifact, requested: now(), decided: null, by: null, comment: null };
  writeJson(gateFile(root, run.id, name), gate);
  addEvent(root, run.id, 'gate.requested', { gate: name, artifact });
  return gate;
}

export function readGate(root, id, name) {
  if (!/^[\w-]+$/.test(name)) throw new FactoryError(`bad gate name: ${name}`);
  return readJson(gateFile(root, id, name));
}

export function decideGate(root, id, name, decision, { by = 'chat', comment = '' } = {}) {
  if (!['approve', 'reject'].includes(decision)) throw new FactoryError('decision must be approve or reject');
  const gate = readGate(root, id, name);
  if (!gate) throw new FactoryError(`no gate "${name}" on run ${id}`);
  if (gate.status !== 'pending') throw new FactoryError(`gate "${name}" was already ${gate.status}`);
  Object.assign(gate, { status: decision === 'approve' ? 'approved' : 'rejected', decided: now(), by, comment });
  writeJson(gateFile(root, id, name), gate);
  addEvent(root, id, 'gate.decided', { gate: name, decision, by, comment });
  return gate;
}

function block(root, run, reason) {
  run.status = 'blocked';
  run.reason = reason;
  saveRun(root, run);
  addEvent(root, run.id, 'run.blocked', { reason });
  return run;
}
export { block as blockRun };

function refuseIfBlocked(run) {
  if (run.status === 'blocked') throw new FactoryError(`run is blocked (${run.reason}); only \`run retry\` can continue it`, 2);
}

/** Clears a block once the user has fixed its cause. The failed stage starts over. */
export function retry(root, run) {
  if (run.status !== 'blocked') throw new FactoryError(`run is ${run.status}, not blocked`);
  for (const s of run.stages) if (['failed', 'running'].includes(s.status)) Object.assign(s, { status: 'pending', iterations: 0, red: 0, verdict: null });
  addEvent(root, run.id, 'run.retried', { was: run.reason });
  run.status = 'running';
  run.reason = null;
  return saveRun(root, run);
}

/** Copies the stage's document templates into the run, so agents need not read outside the project. */
function provideTemplates(root, run, stage) {
  if (!stage.skill) return;
  for (const name of [stage.skill, `factory-${stage.skill}`]) {
    const refs = path.join(assetDir('skills'), name, 'references');
    if (fs.existsSync(refs)) fs.cpSync(refs, path.join(runDir(root, run.id), 'templates'), { recursive: true });
  }
}

/** Throws when the policy changed since the run started. */
export const checkPolicy = (root, run) => requireUnchangedPolicy(root, runDir(root, run.id), run.policy);

export const changedPolicy = (root, run) => policyChanges(root, runDir(root, run.id), run.policy);

/** The pipeline is over: nothing more will rely on evidence from this run unless a revision reopens it. */
export const isFinished = (run) => ['pr_open', 'done', 'failed'].includes(run.status);

const OVERTAKEN = 'policy was accepted while this was under way; nothing was recorded, run it again';

/**
 * Called before evidence is saved. Takes the run as it is on disk now, so that an older copy cannot undo an accept,
 * and refuses when the policy was accepted or changed since the work began.
 */
export function reloadForEvidence(root, run) {
  const fresh = loadRun(root, run.id);
  if ((fresh.policy_accepts ?? 0) !== (run.policy_accepts ?? 0)) throw new FactoryError(OVERTAKEN, 2);
  checkPolicy(root, fresh);
  Object.assign(run, fresh);
}

/**
 * A verdict from a reviewer that was already at work when the policy was accepted says nothing about the new one.
 * Its own stage decides, when that is running: starting it again after the accept is enough. Otherwise the reviewer
 * belongs to a revise stage.
 */
export function refuseOvertakenReview(run, id) {
  const running = (name) => run.stages.find((s) => s.id === name && s.status === 'running');
  const stage = running(id) || running('revise');
  if (stage?.overtaken) {
    throw new FactoryError(`policy was accepted while this was under way; nothing was recorded. Start the ${stage.id} stage again (run stage start ${stage.id}), then the reviewer`, 2);
  }
}

// The stages that produce or rely on evidence.
const CHECKED_STAGES = ['implement', 'revise', 'verify', 'critique', 'pr'];

/** A human accepts the changed policy. Evidence gathered under the old one no longer counts. */
export function acceptPolicy(root, run) {
  for (const rel of Object.values(liveFiles(root))) {
    if (!fs.existsSync(path.join(root, rel))) throw new FactoryError(`cannot accept: ${path.join(root, rel)} is missing`, 2);
  }
  const files = policyChanges(root, runDir(root, run.id), run.policy);
  if (!files.length) return files;
  // Cleared and saved before the copy is replaced: after a crash the run still refuses, and accept is run again.
  run.gate = null;
  run.revert_check = null;
  run.policy_accepts = (run.policy_accepts ?? 0) + 1;
  // A run parked for this decision, not at a gate, carries on.
  if (run.status === 'awaiting_human' && !run.stages.some((s) => s.status === 'gated')) run.status = 'running';
  for (const stage of run.stages) {
    if (stage.status === 'running' && ['verify', 'critique', 'revise'].includes(stage.id)) stage.overtaken = true;
    if (stage.id !== 'verify' && stage.id !== 'critique') continue;
    stage.verdict = null;
    stage.iterations = 0; // the rounds spent reviewing under the old policy do not count
    // A skipped one too: the accepted config may make it apply, and `run next` skips it again if not.
    if (['ok', 'gated', 'skipped'].includes(stage.status)) stage.status = 'pending';
  }
  saveRun(root, run);
  run.policy = copyPolicy(root, runDir(root, run.id));
  saveRun(root, run);
  addEvent(root, run.id, 'policy.accepted', { files });
  return files;
}

export function startStage(root, run, id) {
  const stage = stageOf(run, id);
  if (CHECKED_STAGES.includes(id)) checkPolicy(root, run);
  refuseIfBlocked(run);
  stage.status = 'running';
  stage.iterations += 1;
  stage.red = 0;
  stage.verdict = null;
  delete stage.overtaken;
  // New code needs new evidence: nothing from an earlier attempt counts.
  if (id === 'implement' || id === 'revise') {
    run.gate = null;
    run.revert_check = null;
  }
  stage.started = now();
  stage.ended = null;
  run.status = 'running';
  run.reason = null;
  saveRun(root, run);
  provideTemplates(root, run, stage);
  addEvent(root, run.id, 'stage.start', { iteration: stage.iterations }, { stage: id });
  return stage;
}

/** The reasons a stage may not be reported successful. These are checked in code, not by the agent. */
function unmet(root, run, stage, cfg) {
  if (stage.id === 'architect' && run.arch_needed === null) return 'record the decision first: run set arch_needed=true|false';
  const arch = artifactOf(cfg, 'architect');
  if (stage.id === 'architect' && run.arch_needed && !fs.existsSync(path.join(runDir(root, run.id), arch)))
    return `arch_needed is true but ${arch} does not exist`;
  const refused = stage.id === 'architect' && run.arch_needed && leftOver(root, run, cfg);
  if (refused) return refused;
  if (stage.id === 'spec' && !fs.existsSync(path.join(runDir(root, run.id), ARTIFACTS.spec))) return `${ARTIFACTS.spec} does not exist`;
  const tree = fingerprint(root, run);
  const stale = (evidence) => (evidence?.tree ?? null) !== tree;
  if (stage.id === 'implement' || stage.id === 'revise') {
    if (run.gate?.status !== 'GREEN') return 'the last full gate run is not GREEN';
    if (stale(run.gate)) return 'files changed after the last full gate run; run the gates again';
    const owned = changedFiles(root, run).filter((f) => HUMAN_OWNED.includes(f));
    if (owned.length) return `the change edits human-owned files: ${owned.join(', ')}`;
  }
  if (stage.id === 'implement' && diffLines(run, cfg) > cfg.limits.max_diff_lines)
    return `diff has ${diffLines(run, cfg)} non-test lines, over limits.max_diff_lines=${cfg.limits.max_diff_lines}`;
  if (stage.id === 'verify' || stage.id === 'critique') {
    if (stage.verdict?.verdict !== 'ACCEPT') return `no ACCEPT verdict recorded for ${stage.id}`;
    if (stale(stage.verdict)) return 'files changed after the verdict; verify again';
  }
  if (stage.id === 'pr' || stage.id === 'revise') {
    // Every reviewer that applies to the change as it now is must have accepted it as it now is. A run rebuilt from
    // its PR has stages marked done without a verdict, so the status alone proves nothing.
    for (const review of run.stages.filter((x) => x.id === 'verify' || x.id === 'critique')) {
      if (review.enabled === false || review.status === 'skipped' || !evalCondition(review.when, { root, run, cfg })) continue;
      if (review.verdict?.verdict !== 'ACCEPT') return `${review.id} has not accepted the ${stage.id === 'revise' ? 'revised ' : ''}change`;
      if (stale(review.verdict)) return `files changed after ${review.id} accepted them`;
    }
  }
  if (stage.id === 'pr' && !run.pr) return 'record the PR first: run set pr=<url>';
  return null;
}

export function endStage(root, run, id, { status = 'ok', note = '' } = {}) {
  if (!['ok', 'fail', 'skipped'].includes(status)) throw new FactoryError('status must be ok, fail or skipped');
  if (CHECKED_STAGES.includes(id)) checkPolicy(root, run);
  const cfg = loadConfig(root);
  const stage = stageOf(run, id);
  if (status === 'skipped' && ['implement', 'verify', 'pr'].includes(id)) throw new FactoryError(`${id} cannot be skipped by hand`);
  if (status === 'ok') {
    refuseIfBlocked(run);
    const why = unmet(root, run, stage, cfg);
    if (why) throw new FactoryError(`cannot mark ${id} ok: ${why}`, 2);
  }
  stage.ended = now();
  stage.note = note || stage.note;
  addEvent(root, run.id, 'stage.end', { status, note }, { stage: id });

  if (status === 'fail') {
    const target = stage.loop?.on_reject;
    const max = stage.loop?.max_iterations ?? 1;
    stage.status = 'failed';
    if (target && stage.iterations <= max) {
      const from = run.stages.findIndex((s) => s.id === target);
      const to = run.stages.indexOf(stage);
      for (const s of run.stages.slice(from, to + 1)) if (s.status !== 'skipped') s.status = 'pending';
      saveRun(root, run);
      return run;
    }
    return block(root, run, target ? `max_iterations_exceeded at ${id}` : `stage ${id} failed: ${note || 'no reason given'}`);
  }

  if (status === 'ok' && needsHuman(stage, { root, run, cfg })) {
    stage.status = 'gated';
    requestGate(root, run, id, artifactOf(cfg, id));
    run.status = 'awaiting_human';
  } else {
    stage.status = status;
    if (id === 'pr' || id === 'revise') run.status = 'pr_open';
  }
  return saveRun(root, run);
}

/** Decides what happens next. The orchestrator follows this and never picks a stage itself. */
export function nextAction(root, run) {
  const cfg = loadConfig(root);
  if (['blocked', 'failed'].includes(run.status)) return { action: 'halt', status: run.status, reason: run.reason };
  if (run.status === 'done') return { action: 'done', status: run.status };

  for (;;) {
    const stage = run.stages.find((s) => {
      if (['ok', 'skipped'].includes(s.status)) return false;
      if (s.trigger && !s.triggered) return false;
      return true;
    });

    if (!stage) {
      if (!run.pr) return { action: 'halt', status: 'blocked', reason: 'pipeline ended without a PR' };
      run.status = 'pr_open';
      saveRun(root, run);
      return { action: 'done', status: 'pr_open', pr: run.pr };
    }

    if (stage.status === 'gated') {
      const gate = readGate(root, run.id, stage.id);
      if (gate?.status === 'approved') {
        stage.status = 'ok';
        run.status = 'running';
        saveRun(root, run);
        continue;
      }
      if (gate?.status === 'rejected') {
        stage.status = 'pending';
        stage.feedback = gate.comment || 'rejected without a comment';
        run.status = 'running';
        saveRun(root, run);
        continue;
      }
      return { action: 'await_gate', gate: stage.id, artifact: gate?.artifact, run_dir: runDir(root, run.id), unattended: run.unattended };
    }

    // Extra slices repeat implement → verify → critique before the PR.
    if (stage.id === 'pr' && run.slice < run.slices) {
      run.slice += 1;
      run.slice_base = (run.worktree && git(run.worktree, ['rev-parse', 'HEAD'], { allowFail: true })) || run.slice_base || run.base;
      for (const s of run.stages) if (['implement', 'verify', 'critique'].includes(s.id)) Object.assign(s, { status: 'pending', iterations: 0 });
      saveRun(root, run);
      continue;
    }

    const skip = stage.enabled === false ? 'disabled' : !evalCondition(stage.when, { root, run, cfg }) ? `when ${stage.when} is false` : null;
    if (skip) {
      stage.status = 'skipped';
      stage.note = skip;
      saveRun(root, run);
      addEvent(root, run.id, 'stage.skipped', { reason: skip }, { stage: stage.id });
      continue;
    }

    const tier = ['triage', 'spec', 'implement', 'revise'].includes(stage.id) ? 'fast' : 'deep';
    return {
      action: 'stage',
      stage: stage.id,
      skill: stage.skill,
      agent: stage.agent || null,
      model: stage.model || (stage.agent ? cfg.models[stage.model_tier || tier] : null),
      iteration: stage.iterations + 1,
      slice: run.slices > 1 ? `${run.slice}/${run.slices}` : undefined,
      feedback: stage.feedback,
      debate: stage.debate,
      run: run.id,
      run_dir: runDir(root, run.id),
      worktree: run.worktree,
      ...policyFiles(root),
      ...documentsOf(root, run, cfg, stage.id),
      unattended: run.unattended,
    };
  }
}

/** Marks runs whose PR was merged or closed as done, so they leave the review queue. */
export function syncRuns(root) {
  for (const run of listRuns(root).filter((r) => r.status === 'pr_open' && r.pr?.startsWith('local:') && r.branch)) {
    const tip = git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${run.branch}`], { allowFail: true });
    const merged = tip && tip !== run.base && git(root, ['merge-base', '--is-ancestor', tip, run.base_branch], { allowFail: true }) !== null;
    if (tip && !merged) continue;
    run.status = 'done';
    run.reason = merged ? 'merged' : 'closed';
    saveRun(root, run);
  }
  for (const run of listRuns(root).filter((r) => r.status === 'pr_open' && /^https:\/\//.test(r.pr || ''))) {
    const res = sh('gh', ['pr', 'view', run.pr, '--json', 'state,reviewDecision'], { cwd: root });
    if (res.status !== 0) continue;
    const data = JSON.parse(res.stdout);
    run.review = data.reviewDecision || null;
    if (data.state !== 'OPEN') {
      run.status = 'done';
      run.reason = data.state.toLowerCase();
    }
    saveRun(root, run);
  }
}

export function checkStop(root, run = null, { sync = true } = {}) {
  const cfg = loadConfig(root);
  const reasons = [];
  if (sync) syncRuns(root);
  const queue = listRuns(root).filter((r) => r.status === 'pr_open' && r.id !== run?.id).length;
  if (cfg.stop_conditions.includes('review_queue_full') && queue >= cfg.limits.review_queue_max)
    reasons.push(`review_queue_full: ${queue} PR(s) await review, limit ${cfg.limits.review_queue_max}`);
  if (run?.status === 'blocked') reasons.push(run.reason);
  if (run && cfg.stop_conditions.includes('diff_too_large') && diffLines(run, cfg) > cfg.limits.max_diff_lines)
    reasons.push(`diff_too_large: ${diffLines(run, cfg)} lines, limit ${cfg.limits.max_diff_lines}`);
  if (run && cfg.stop_conditions.includes('protected_path_touched_without_approval')) {
    const touched = changedFiles(root, run).filter((f) => matchAny(f, cfg.paths.protected) && !(run.approved_paths || []).includes(f));
    if (touched.length) reasons.push(`protected_path_touched_without_approval: ${touched.join(', ')}`);
  }
  return reasons;
}

export function trigger(root, run, name) {
  const stage = run.stages.find((s) => s.trigger === name);
  if (!stage) throw new FactoryError(`no stage is triggered by ${name}`);
  const max = stage.loop?.max_iterations ?? 1;
  if (stage.iterations >= max) return block(root, run, `max_iterations_exceeded at ${stage.id}`);
  stage.triggered = true;
  stage.status = 'pending';
  // The changes need fresh gates, a fresh revert-check and a fresh verdict.
  run.gate = null;
  run.revert_check = null;
  for (const s of run.stages) if (s.id === 'verify' || s.id === 'critique') s.verdict = null;
  run.status = 'running';
  saveRun(root, run);
  addEvent(root, run.id, 'stage.triggered', { trigger: name }, { stage: stage.id });
  return run;
}
