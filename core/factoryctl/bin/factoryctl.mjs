import fs from 'node:fs';
import { FactoryError, parseArgs, repoRoot, readJson, git, matchAny } from '../lib/util.mjs';
import { loadConfig } from '../lib/config.mjs';
import * as runs from '../lib/run.mjs';
import { runGates, revertCheck, recordVerdict, workdirOf } from '../lib/quality.mjs';
import * as sandbox from '../lib/sandbox.mjs';
import { claim, revisePr, reviseLocal } from '../lib/claim.mjs';
import { handleHook } from '../lib/hook.mjs';
import * as init from '../lib/init.mjs';
import { serve } from '../lib/dashboard.mjs';

const HELP = `factoryctl: state, gates and sandbox for the software factory

  config resolve                      print the merged configuration
  init-scan | init-write --answers <file|json> | labels create | doctor
  run new (--task <text> | --issue <n>) [--unattended] [--arch|--no-arch]
  run next | show | list | use <id> | park | sync | trigger <name> | block <reason>
  run retry                           continue a blocked run (a human confirms)
  run stage start|end <stage> [--status ok|fail|skipped] [--note <text>]
  run set key=value ...               arch_needed, slices, pr, approved_paths
  check-stop
  gate request|status|wait|decide <name> [approve|reject] [--comment <t>] [--timeout <sec>]
  gates fast|full|deep                quality gates, ends with the FACTORY_GATES line
  revise --pr <n> | --run <id>        queue the revise stage for a factory PR or local branch
  claim | diff | revert-check | verdict <verify|critique> ACCEPT|REJECT --findings <text>
  sandbox build|deps|exec|ps|shell|clean [-- <command>]
  event <type> --data <json>
  status | dashboard [--port <n>] | hook <event> [--harness antigravity]

Every run command accepts --run <id>; the default is the current run.`;

const print = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

const answersFrom = (value) => {
  if (!value || value === true) return {};
  const text = fs.existsSync(value) ? fs.readFileSync(value, 'utf8') : value;
  return JSON.parse(text);
};

function statusText(root) {
  const cfg = loadConfig(root);
  runs.syncRuns(root);
  const all = runs.listRuns(root);
  const line = (r, extra = '') => `  ${r.id}  ${r.task.slice(0, 60)}${extra}`;
  const gated = all.filter((r) => r.status === 'awaiting_human');
  const prs = all.filter((r) => r.status === 'pr_open');
  const out = ['NEEDS YOU'];
  for (const r of gated) out.push(line(r, `  → approve gate "${r.stages.find((s) => s.status === 'gated')?.id}"`));
  for (const r of prs) out.push(line(r, `  → review ${r.pr}${r.review ? ` (${r.review})` : ''}`));
  if (!gated.length && !prs.length) out.push('  nothing');
  out.push('', `REVIEW QUEUE ${prs.length}/${cfg.limits.review_queue_max}${prs.length >= cfg.limits.review_queue_max ? '  FULL: new work is refused' : ''}`);
  for (const [title, status] of [['RUNNING', ['running']], ['BLOCKED OR FAILED', ['blocked', 'failed']]]) {
    const list = all.filter((r) => status.includes(r.status));
    if (list.length) out.push('', title, ...list.map((r) => line(r, r.reason ? `  (${r.reason})` : '')));
  }
  return out.join('\n');
}

async function readStdin() {
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

async function main(argv) {
  const { _: [cmd, sub, ...more], flags, rest } = parseArgs(argv);
  if (!cmd || cmd === 'help' || flags.help) return print(HELP);

  if (cmd === 'hook') {
    let result = { stdout: flags.harness === 'antigravity' ? '{}' : '', stderr: '', code: 0 };
    let payload = {};
    try {
      payload = JSON.parse((await readStdin()) || '{}');
      result = handleHook(sub, payload, flags.harness);
    } catch (e) {
      // A guard that crashes must not silently allow a merge or force push.
      const risky = sub === 'PreToolUse' && /pr\s+merge|push\s.*(--force|-f\b)/.test(JSON.stringify(payload));
      if (risky) {
        result = flags.harness === 'antigravity'
          ? { stdout: JSON.stringify({ decision: 'deny', reason: `factory guard error: ${e.message}` }), stderr: '', code: 0 }
          : { stdout: '', stderr: `factory guard error: ${e.message}`, code: 2 };
      }
    }
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.code;
    return;
  }

  const root = repoRoot();
  const runId = typeof flags.run === 'string' ? flags.run : runs.currentId(root);
  const run = () => runs.loadRun(root, runId);
  const maybeRun = () => (runId && fs.existsSync(runs.runDir(root, runId)) ? run() : null);

  switch (cmd) {
    case 'config': return print(loadConfig(root));
    case 'init-scan': return print(init.scan(root));
    case 'init-write': return print(init.write(root, answersFrom(flags.answers)));
    case 'labels': return print(init.createLabels(root));
    case 'doctor': {
      const report = init.doctor(root);
      for (const c of report.checks) print(`${c.ok ? 'ok  ' : c.required ? 'FAIL' : 'warn'}  ${c.name}: ${c.detail}`);
      process.exitCode = report.ok ? 0 : 2;
      return;
    }
    case 'status': return print(statusText(root));
    case 'dashboard': return serve(root, flags.port ? Number(flags.port) : loadConfig(root).dashboard.port);

    case 'run': {
      if (sub === 'new') {
        const stop = runs.checkStop(root);
        if (stop.length) throw new FactoryError(`STOP: ${stop.join('; ')}`, 2);
        const created = runs.newRun(root, {
          task: typeof flags.task === 'string' ? flags.task : more[0],
          issue: flags.issue ? Number(String(flags.issue).replace('#', '')) : undefined,
          unattended: !!flags.unattended,
          arch: flags.arch ? true : flags['no-arch'] ? false : undefined,
        });
        return print({ run: created.id, run_dir: runs.runDir(root, created.id), task: created.task, issue: created.issue });
      }
      if (sub === 'list') return print(runs.listRuns(root).map((r) => ({ id: r.id, status: r.status, task: r.task, pr: r.pr })));
      if (sub === 'use') { runs.setCurrent(root, more[0]); return print(`current run: ${more[0]}`); }
      if (sub === 'sync') { runs.syncRuns(root); return print('synced'); }
      if (sub === 'show') return print(run());
      if (sub === 'next') return print(runs.nextAction(root, run()));
      if (sub === 'trigger') return print(runs.nextAction(root, runs.trigger(root, run(), more[0])));
      if (sub === 'block') return print(runs.blockRun(root, run(), more.join(' ') || 'blocked'));
      if (sub === 'retry') { const r = runs.retry(root, run()); return print(runs.nextAction(root, r)); }
      if (sub === 'park') {
        const r = run();
        r.status = 'awaiting_human';
        runs.saveRun(root, r);
        runs.addEvent(root, r.id, 'run.parked', {});
        return print('parked');
      }
      if (sub === 'stage') {
        const [op, id] = more;
        if (op === 'start') return print(runs.startStage(root, run(), id));
        if (op === 'end') {
          const r = runs.endStage(root, run(), id, { status: flags.status || 'ok', note: typeof flags.note === 'string' ? flags.note : '' });
          return print({ status: r.status, reason: r.reason, stage: r.stages.find((s) => s.id === id).status });
        }
      }
      if (sub === 'set') {
        const r = run();
        for (const pair of more) {
          const [key, ...v] = pair.split('=');
          const value = v.join('=');
          if (key === 'arch_needed') r.arch_needed = r.arch_override ?? value === 'true';
          else if (key === 'slices') r.slices = Math.max(1, Math.min(20, Number(value) || 1));
          else if (key === 'pr') r.pr = value;
          else if (key === 'approved_paths') r.approved_paths = value.split(',').filter(Boolean);
          else throw new FactoryError(`cannot set ${key}`);
        }
        runs.saveRun(root, r);
        runs.addEvent(root, r.id, 'run.set', { values: more });
        return print({ arch_needed: r.arch_needed, slices: r.slices, pr: r.pr });
      }
      break;
    }

    case 'revise': {
      if (!flags.pr && typeof flags.run !== 'string') throw new FactoryError('usage: revise --pr <number> | revise --run <id>');
      const r = flags.pr ? revisePr(root, flags.pr, { unattended: !!flags.unattended }) : reviseLocal(root, flags.run);
      return print(runs.nextAction(root, r));
    }

    case 'check-stop': {
      const reasons = runs.checkStop(root, maybeRun());
      print(reasons.length ? `STOP: ${reasons.join('; ')}` : 'ok');
      process.exitCode = reasons.length ? 2 : 0;
      return;
    }

    case 'gate': {
      const [name, decision] = more;
      const r = run();
      if (sub === 'request') return print(runs.requestGate(root, r, name, typeof flags.artifact === 'string' ? flags.artifact : undefined));
      if (sub === 'status') return print(runs.readGate(root, r.id, name) || { status: 'none' });
      if (sub === 'decide') return print(runs.decideGate(root, r.id, name, decision, { by: flags.by || 'chat', comment: typeof flags.comment === 'string' ? flags.comment : '' }));
      if (sub === 'wait') {
        const deadline = Date.now() + (Number(flags.timeout) || 3600) * 1000;
        for (;;) {
          const gate = runs.readGate(root, r.id, name);
          if (!gate) throw new FactoryError(`no gate ${name}`);
          if (gate.status !== 'pending') {
            print(gate);
            process.exitCode = gate.status === 'approved' ? 0 : 3;
            return;
          }
          if (Date.now() > deadline) { print('timeout'); process.exitCode = 4; return; }
          await new Promise((res) => setTimeout(res, 2000));
        }
      }
      break;
    }

    case 'gates': {
      const result = runGates(root, sub || 'full', maybeRun());
      print(result.line);
      process.exitCode = result.status === 'GREEN' ? 0 : result.status === 'RED' ? 1 : 2;
      return;
    }
    case 'claim': {
      const r = claim(root, run());
      return print({ branch: r.branch, worktree: r.worktree, base: r.base, adr: r.adr });
    }
    case 'diff': {
      const r = run();
      const cfg = loadConfig(root);
      const files = runs.changedFiles(root, r);
      return print({
        base: r.base,
        worktree: r.worktree,
        files,
        non_test_lines: runs.diffLines(r, cfg),
        changed_existing_tests: files.filter((f) => matchAny(f, cfg.paths.tests) && git(r.worktree, ['cat-file', '-e', `${r.base}:${f}`], { allowFail: true }) !== null),
        protected: files.filter((f) => matchAny(f, cfg.paths.protected)),
        load_bearing: files.filter((f) => matchAny(f, cfg.paths.load_bearing)),
      });
    }
    case 'revert-check': {
      const result = revertCheck(root, run());
      print(`REVERT_CHECK: ${result.result} (${result.detail})`);
      process.exitCode = ['PASS', 'N/A'].includes(result.result) ? 0 : 1;
      return;
    }
    case 'verdict':
      return print(recordVerdict(root, run(), sub, String(more[0]).toUpperCase(), typeof flags.findings === 'string' ? flags.findings : ''));

    case 'sandbox': {
      const cfg = loadConfig(root);
      const r = maybeRun();
      const workdir = workdirOf(root, r);
      if (sub === 'build') return print(sandbox.buildImage(root, workdir));
      if (sub === 'deps') return print(sandbox.installDeps(root, cfg, workdir, { force: !!flags.force, runId: r?.id }));
      if (sub === 'ps') return print(sandbox.containers(root));
      if (sub === 'clean') return print(sandbox.clean(root));
      if (sub === 'shell') return print(`docker run --rm -it -v '${workdir}:/workspace' -w /workspace ${sandbox.buildImage(root, workdir).tag} sh`);
      if (sub === 'exec') {
        if (!rest.length) throw new FactoryError('usage: sandbox exec -- <command>');
        const mode = sandbox.executionMode(cfg);
        if (mode === 'unavailable') throw new FactoryError('Docker is required but unavailable', 2);
        const res = sandbox.execute(root, cfg, rest.join(' '), { workdir, mode, runId: r?.id });
        process.exitCode = res.code;
        return;
      }
      break;
    }

    case 'event': {
      const r = run();
      runs.addEvent(root, r.id, sub, flags.data ? JSON.parse(flags.data) : {});
      return print('ok');
    }
  }
  throw new FactoryError(`unknown command: ${[cmd, sub].filter(Boolean).join(' ')}\n\n${HELP}`);
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e instanceof FactoryError ? e.message : e.stack);
  process.exitCode = e.exitCode || 1;
});
