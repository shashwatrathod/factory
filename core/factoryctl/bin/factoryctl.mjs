import fs from 'node:fs';
import { FactoryError, parseArgs, repoRoot, readJson, git, matchAny } from '../lib/util.mjs';
import { loadConfig } from '../lib/config.mjs';
import * as runs from '../lib/run.mjs';
import { readSummary, refreshCost } from '../lib/cost.mjs';
import { settleLedger, reportData } from '../lib/ledger.mjs';
import { runGates, revertCheck, recordVerdict, workdirOf } from '../lib/quality.mjs';
import * as sandbox from '../lib/sandbox.mjs';
import { claim, revisePr, reviseLocal } from '../lib/claim.mjs';
import { handleHook } from '../lib/hook.mjs';
import { configPaths, requirePolicy } from '../lib/layout.mjs';
import * as init from '../lib/init.mjs';
import { serve, serveAll } from '../lib/dashboard.mjs';
import { addProject, projectsCommand, registryFile } from '../lib/projects.mjs';

const HELP = `factoryctl: state, gates and sandbox for the software factory

  config resolve                      print the merged configuration
  config paths                        mode (private or team) and where the policy files are
  init-scan | init-write --answers <file|json> | labels create | doctor
  init-mode team                      make a private setup committable; commits nothing
  run new (--task <text> | --issue <n>) [--unattended] [--arch|--no-arch]
  run next | show | list | use <id> | park | sync | trigger <name> | block <reason>
  run retry                           continue a blocked run (a human confirms)
  run policy accept                   accept a charter or config changed during the run (a human confirms)
  run stage start|end <stage> [--status ok|fail|skipped] [--note <text>]
  run set key=value ...               arch_needed, slices, pr, approved_paths
  check-stop
  cost [--run <id>] [--json] [--force]  tokens and USD of a run, by stage, agent and model
  report [--json] [--since <date>] [--reprice]  cost of every recorded run
  gate request|status|wait|decide <name> [approve|reject] [--comment <t>] [--timeout <sec>]
  gates fast|full|deep                quality gates, ends with the FACTORY_GATES line
  revise --pr <n> | --run <id>        queue the revise stage for a factory PR or local branch
  claim | diff | revert-check | verdict <verify|critique> ACCEPT|REJECT --findings <text>
  sandbox build|deps|exec|ps|shell|clean [-- <command>]
  event <type> --data <json>
  projects add [--path <dir>] | list [--json] | remove <id>   repositories the central dashboard serves
  status | dashboard [--port <n>] [--all] | hook <event> [--harness antigravity]

Every run command accepts --run <id>; the default is the current run.`;

const print = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

const answersFrom = (value) => {
  if (!value || value === true) return {};
  const text = fs.existsSync(value) ? fs.readFileSync(value, 'utf8') : value;
  return JSON.parse(text);
};

// The cost snapshot and the ledger step never change stdout or an exit code: a failure is a warning on stderr.
function snapshot(root, id) {
  try { refreshCost(root, id, { waitMs: 0 }); } catch (e) { console.error(`warning: cost refresh failed: ${e.message}`); }
}

function settle(root, opts) {
  try {
    for (const e of settleLedger(root, opts).errors) console.error(`warning: ledger step failed for run ${e.run}: ${e.message}`);
  } catch (e) {
    console.error(`warning: ledger step failed: ${e.message}`);
  }
}

const usd = (v) => (typeof v === 'number' ? `$${v.toFixed(4)}` : '$n/a');
const assumedLine = (a) => `assumed: ${a.replace(/\.cache_read$/, '')} cache_read rate is assumed (0.1x input)`;
const notes = (d) => [
  ...(d.unpriced.length ? [`unpriced: ${d.unpriced.join(', ')}  (tokens counted, cost not in the total)`] : []),
  ...d.assumed.map(assumedLine),
  ...(d.problems.length ? ['problems:', ...d.problems.map((p) => `  - ${p}`)] : []),
];

function costText(run, s, refresh) {
  const t = s.tokens;
  const group = (title, map) => [`by ${title}:`, ...Object.entries(map).map(([k, v]) => `  ${k}  ${v.messages} messages  ${usd(v.usd)}`)];
  return [
    `run ${run.id} (${run.status})`,
    `coverage: ${s.coverage}  transcripts: ${s.transcripts}  messages: ${s.messages}  malformed lines skipped: ${s.skipped_lines.malformed}`,
    `tokens: input ${t.input}, output ${t.output}, cache read ${t.cache_read}, cache write 5m ${t.cache_write_5m}, cache write 1h ${t.cache_write_1h}`,
    `cost: ${usd(s.usd)}  (prices as of ${s.as_of})`,
    ...group('stage', s.by_stage), ...group('agent', s.by_agent), ...group('model', s.by_model),
    ...notes(s),
    `refresh: ${refresh}`,
  ];
}

function reportText(d) {
  const out = [`cost report (prices as of ${d.as_of}${d.repriced ? ', repriced' : ''})`];
  if (!d.runs.length) return [...out, 'no runs recorded yet'];
  for (const r of d.runs) out.push(`${r.run}  ${r.status}  ${r.coverage}  ${r.messages} messages  ${usd(r.usd)}  ${r.task.slice(0, 40)}`);
  const t = d.totals;
  return [...out, `total: ${t.runs} runs (${t.settled} settled, ${t.unsettled} unsettled), ${usd(t.usd)}, ${t.runs_without_cost} without cost data`, ...notes(d)];
}

function statusText(root) {
  const cfg = loadConfig(root);
  runs.syncRuns(root);
  settle(root);
  const all = runs.listRuns(root);
  const line = (r, extra = '') => `  ${r.id}  ${r.task.slice(0, 60)}${extra}`;
  const gated = all.filter((r) => r.status === 'awaiting_human');
  const prs = all.filter((r) => r.status === 'pr_open');
  const out = ['NEEDS YOU'];
  for (const r of gated) {
    const changed = runs.changedPolicy(root, r);
    out.push(line(r, changed.length
      ? `  → policy changed (${changed.join(', ')}): review it, then run policy accept --run ${r.id}`
      : `  → approve gate "${r.stages.find((s) => s.status === 'gated')?.id}"`));
  }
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
    case 'config': return print(sub === 'paths' ? configPaths(root) : loadConfig(root));
    case 'init-mode':
      if (sub !== 'team') throw new FactoryError('usage: init-mode team');
      return print(init.initTeam(root));
    case 'init-scan': return print(init.scan(root));
    case 'init-write': {
      const report = init.write(root, answersFrom(flags.answers));
      // Registering is a convenience: a failure is a warning and never changes stdout or the exit code.
      try { addProject(root); } catch (e) { console.error(`warning: could not register this repository in ${registryFile()}: ${e.reason ?? e.message}`); }
      return print(report);
    }
    case 'projects': return print(projectsCommand(sub, more, flags));
    case 'labels': return print(init.createLabels(root));
    case 'doctor': {
      const report = init.doctor(root);
      for (const c of report.checks) print(`${c.ok ? 'ok  ' : c.required ? 'FAIL' : 'warn'}  ${c.name}: ${c.detail}`);
      process.exitCode = report.ok ? 0 : 2;
      return;
    }
    case 'status': return print(statusText(root));
    case 'dashboard':
      if (flags.all) return serveAll(flags.port ? Number(flags.port) : 4747);
      return serve(root, flags.port ? Number(flags.port) : loadConfig(root).dashboard.port);

    case 'run': {
      if (sub === 'new') {
        const stop = runs.checkStop(root);
        settle(root);
        if (stop.length) throw new FactoryError(`STOP: ${stop.join('; ')}`, 2);
        requirePolicy(root, { unattended: !!flags.unattended });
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
      if (sub === 'policy' && more[0] === 'accept') {
        const files = runs.acceptPolicy(root, run());
        return print(files.length ? `policy accepted: ${files.join(', ')}` : 'policy unchanged');
      }
      if (sub === 'sync') { runs.syncRuns(root); settle(root); return print('synced'); }
      if (sub === 'show') return print(run());
      if (sub === 'next') {
        const r = run();
        print(runs.nextAction(root, r));
        snapshot(root, r.id);
        return;
      }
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
          print({ status: r.status, reason: r.reason, stage: r.stages.find((s) => s.id === id).status });
          snapshot(root, r.id);
          return;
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
      const r = flags.pr ? revisePr(root, flags.pr, { unattended: !!flags.unattended, beforeCreate: () => requirePolicy(root, { unattended: !!flags.unattended }) }) : reviseLocal(root, flags.run);
      return print(runs.nextAction(root, r));
    }

    case 'check-stop': {
      const current = maybeRun();
      const reasons = runs.checkStop(root, current);
      settle(root);
      print(reasons.length ? `STOP: ${reasons.join('; ')}` : 'ok');
      process.exitCode = reasons.length ? 2 : 0;
      if (current) snapshot(root, current.id);
      return;
    }

    case 'cost': {
      const res = refreshCost(root, runId, { force: !!flags.force, waitMs: 3000 });
      if (res.status === 'busy') throw new FactoryError(`cost refresh for run ${res.run} is busy (another process holds cost/refresh.lock); try again`);
      const summary = readSummary(root, res.run);
      if (flags.json) return print({ ...summary, refresh: res.status });
      const lines = costText(run(), summary, res.status);
      if (res.status === 'kept') lines.push(`kept the stored summary: ${res.reason === 'missing_transcript' ? 'a transcript file is no longer there' : 'the new scan found fewer messages or transcripts than the stored one'}; run cost --force to replace it`);
      return print(lines.join('\n'));
    }

    case 'report': {
      if (flags.since !== undefined && Number.isNaN(Date.parse(flags.since))) throw new FactoryError('--since must be a date such as 2026-11-03');
      try { runs.syncRuns(root); } catch (e) { console.error(`warning: sync failed: ${e.message}`); }
      settle(root, { backfill: true });
      const data = reportData(root, { since: flags.since ?? null, reprice: !!flags.reprice });
      return print(flags.json ? data : reportText(data).join('\n'));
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
