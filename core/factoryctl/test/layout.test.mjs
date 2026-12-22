// Where the factory keeps its files, private and team modes, and the guards around them.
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
import { runGates } from '../lib/quality.mjs';
import { claim } from '../lib/claim.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const BIN = path.join(REPO, 'core/factoryctl/bin/factoryctl.mjs');
const HOST = { execution_mode: 'host', commands: { types: 'true', test: 'true' } };

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
const file = (root, rel) => path.join(root, rel);
const has = (root, rel) => fs.existsSync(file(root, rel));
const read = (root, rel) => fs.readFileSync(file(root, rel), 'utf8');
const write = (root, rel, text) => {
  fs.mkdirSync(path.dirname(file(root, rel)), { recursive: true });
  fs.writeFileSync(file(root, rel), text);
};
const status = (root) => git(root, 'status', '--porcelain', '--untracked-files=all');
const untracked = (root) => git(root, 'ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean).sort();
const ignored = (root, rel) => spawnSync('git', ['check-ignore', '-q', rel], { cwd: root }).status === 0;
const commit = (root, message = 'x') => {
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', message);
};

function tmp(t, prefix = 'layout-') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A git repository with one commit and no factory. */
function repo(t) {
  const root = tmp(t);
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 't@example.com');
  git(root, 'config', 'user.name', 't');
  write(root, 'README.md', 'x\n');
  commit(root, 'init');
  return root;
}

/** The layout every setup had before this change, committed. */
function legacy(t) {
  const root = repo(t);
  write(root, '.factory/factory.yaml', 'execution: { mode: host }\ngates: { commands: { types: "true", test: "true" } }\n');
  write(root, 'docs/factory/CHARTER.md', '# Charter\n');
  write(root, '.gitignore', '.factory/runs/\n.factory/worktrees/\n.factory/current\n');
  commit(root, 'factory');
  return root;
}

/** Every file of the checkout and the local exclude file, to prove that nothing was written. */
function snapshot(root) {
  const out = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.name === '.git') continue;
      if (e.isDirectory()) walk(full);
      else out[path.relative(root, full)] = fs.readFileSync(full, 'utf8');
    }
  };
  walk(root);
  if (has(root, '.git/info/exclude')) out.exclude = read(root, '.git/info/exclude');
  return out;
}

function cli(t, root, ...args) {
  const res = spawnSync(process.execPath, [BIN, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, FACTORY_HOME: tmp(t, 'home-') } });
  return { code: res.status, out: res.stdout, err: res.stderr };
}

const DENY = ['Edit(.factory/CHARTER.md)', 'Edit(.factory/factory.yaml)', 'Bash(gh pr merge:*)'];
const denies = (root, rel) => JSON.parse(read(root, rel)).permissions.deny;

test('B-01 new setup is private and leaves git status unchanged', (t) => {
  const root = repo(t);
  const before = status(root);
  const report = init.write(root, { purpose: 'x' });
  for (const rel of ['.factory/CHARTER.md', '.factory/factory.yaml', '.factory/sandbox/Dockerfile', '.factory/decisions/.gitkeep']) assert.ok(has(root, rel), rel);
  assert.equal(read(root, '.factory/.gitignore'), '*\n');
  assert.equal(status(root), before);
  for (const rel of ['AGENTS.md', 'CLAUDE.md', '.gitignore', '.claude/settings.json', 'docs']) assert.equal(has(root, rel), false, rel);
  assert.deepEqual(report.notes, []);
});

test('B-02 private deny rules are local and excluded once', (t) => {
  const root = repo(t);
  write(root, '.claude/settings.local.json', JSON.stringify({ env: { A: '1' }, permissions: { allow: ['Read'], deny: ['Bash(curl:*)'] } }));
  init.write(root, { purpose: 'x' });
  const local = JSON.parse(read(root, '.claude/settings.local.json'));
  assert.deepEqual(local.permissions.deny, ['Bash(curl:*)', ...DENY]);
  assert.deepEqual(local.permissions.allow, ['Read']);
  assert.deepEqual(local.env, { A: '1' });
  init.write(root, { purpose: 'x' });
  const lines = read(root, '.git/info/exclude').split('\n').filter((l) => l === '.claude/settings.local.json');
  assert.equal(lines.length, 1);

  const already = repo(t);
  write(already, '.gitignore', '.claude/\n');
  const before = read(already, '.git/info/exclude');
  init.write(already, { purpose: 'x' });
  assert.equal(read(already, '.git/info/exclude'), before);
});

test('B-03 tracked local settings are not touched', (t) => {
  const root = repo(t);
  write(root, '.claude/settings.local.json', '{}\n');
  commit(root);
  const exclude = read(root, '.git/info/exclude');
  const report = init.write(root, { purpose: 'x' });
  assert.equal(read(root, '.claude/settings.local.json'), '{}\n');
  assert.equal(read(root, '.git/info/exclude'), exclude);
  assert.ok(report.notes.includes('.claude/settings.local.json is tracked by Git, so the safety rules were not added to it'));
});

test('B-04 team setup lists only policy files', (t) => {
  const root = repo(t);
  init.write(root, { purpose: 'x', mode: 'team' });
  const own = untracked(root).filter((f) => f.startsWith('.factory/'));
  assert.deepEqual(own.filter((f) => !/^\.factory\/(sandbox|decisions)\//.test(f)), ['.factory/.gitignore', '.factory/CHARTER.md', '.factory/factory.yaml']);
  assert.ok(own.includes('.factory/sandbox/Dockerfile') && own.includes('.factory/decisions/.gitkeep'));
  assert.match(read(root, 'AGENTS.md'), /`\.factory\/CHARTER\.md`/);
  assert.match(read(root, 'AGENTS.md'), /`\.factory\/decisions\/`/);
  assert.match(read(root, 'CLAUDE.md'), /^@AGENTS\.md$/m);
  assert.deepEqual(denies(root, '.claude/settings.json'), DENY);
});

test('B-05 team mode ignores unlisted runtime files', (t) => {
  const root = repo(t);
  init.write(root, { purpose: 'x', mode: 'team' });
  commit(root);
  for (const rel of ['.factory/newthing.json', '.factory/runs/r/run.json', '.factory/worktrees/r/x', '.factory/cache/deps-x', '.factory/current']) write(root, rel, '{}');
  assert.equal(status(root), '');
  fs.rmSync(file(root, '.factory/.gitignore'));
  for (const dir of ['runs', 'worktrees', 'cache']) assert.equal(read(root, `.factory/${dir}/.gitignore`), '*\n');
  assert.ok(!untracked(root).some((f) => /^\.factory\/(runs|worktrees|cache)\//.test(f)));

  // A teammate's clone never runs init: the folders get their ignore file when they are first used.
  const clone = repo(t);
  write(clone, '.factory/factory.yaml', 'execution: { mode: host }\n');
  commit(clone);
  const run = runs.newRun(clone, { task: 'x', arch: false });
  claim(clone, run);
  assert.equal(read(clone, '.factory/runs/.gitignore'), '*\n');
  assert.equal(read(clone, '.factory/worktrees/.gitignore'), '*\n');
  assert.deepEqual(runs.listRuns(clone).map((r) => r.id), [run.id]);
});

test('B-06 second init changes nothing', (t) => {
  for (const mode of ['private', 'team']) {
    const root = repo(t);
    init.write(root, { purpose: 'x', mode });
    const before = snapshot(root);
    for (const answers of [{ purpose: 'x', mode }, { purpose: 'x' }]) {
      const second = init.write(root, answers);
      assert.deepEqual([second.created, second.updated, second.proposed], [[], [], []], mode);
    }
    assert.deepEqual(snapshot(root), before, mode);
  }
});

test('B-07 legacy setup stays in docs/factory', (t) => {
  const root = legacy(t);
  init.write(root, { purpose: 'x', unattended: true });
  assert.equal(has(root, '.factory/CHARTER.md'), false);
  assert.equal(has(root, '.factory/.gitignore'), false);
  assert.ok(has(root, 'docs/factory/decisions/.gitkeep'));
  assert.match(read(root, 'AGENTS.md'), /`docs\/factory\/CHARTER\.md`/);
  assert.match(read(root, 'AGENTS.md'), /`docs\/factory\/decisions\/`/);
  assert.equal(denies(root, '.claude/settings.json')[0], 'Edit(docs/factory/CHARTER.md)');
  for (const rel of ['docs/factory/ROUTINES.md', 'scripts/factory-headless.sh']) assert.ok(has(root, rel), rel);
  assert.match(read(root, 'docs/factory/ROUTINES.md'), /`scripts\/factory-headless\.sh`/);
  assert.match(read(root, 'scripts/factory-headless.sh'), /\/path\/to\/repo\/scripts\/factory-headless\.sh/);
});

test('B-08 impossible mode answers write nothing', (t) => {
  const refuse = (root, answers, message) => {
    const before = snapshot(root);
    assert.throws(() => init.write(root, answers), (e) => e.message === message && e.exitCode === 1, message);
    assert.deepEqual(snapshot(root), before);
  };
  refuse(repo(t), { mode: 'public' }, 'mode must be one of private, team');
  const team = repo(t);
  init.write(team, { mode: 'team' });
  refuse(team, { mode: 'private' }, 'this repository is already set up in team mode; going back to private is manual');
  refuse(legacy(t), { mode: 'private' }, 'this repository is already set up in team mode; going back to private is manual');
  const own = repo(t);
  init.write(own, {});
  refuse(own, { mode: 'team' }, 'this repository is set up in private mode; run init-mode team');
});

test('B-09 private unattended is refused', (t) => {
  const message = 'unattended runs need team mode: CI and cron cannot see private files';
  const root = repo(t);
  for (const answers of [{ unattended: true }, { unattended: true, mode: 'private' }]) {
    const before = snapshot(root);
    assert.throws(() => init.write(root, answers), { message });
    assert.deepEqual(snapshot(root), before);
  }
  init.write(root, {});
  const before = snapshot(root);
  assert.throws(() => init.write(root, { unattended: true }), { message });
  assert.deepEqual(snapshot(root), before);
});

test('B-10 team unattended destinations', (t) => {
  const root = repo(t);
  const report = init.write(root, { mode: 'team', unattended: true });
  for (const rel of ['.github/workflows/factory-triage.yml', '.github/workflows/factory-pr.yml', '.factory/ROUTINES.md', '.factory/factory-headless.sh']) {
    assert.ok(has(root, rel), rel);
    assert.ok(!ignored(root, rel), `${rel} is committable`);
  }
  assert.equal(has(root, 'scripts'), false);
  for (const rel of report.created.filter((f) => !f.startsWith('.git/'))) assert.doesNotMatch(read(root, rel), /scripts\/factory-headless/, rel);
  assert.match(read(root, '.factory/ROUTINES.md'), /`\.factory\/factory-headless\.sh`/);
  // One level below the root, so `cd "$(dirname "$0")/.."` still lands there.
  assert.match(read(root, '.factory/factory-headless.sh'), /cd "\$\(dirname "\$0"\)\/\.\."/);
});

test('B-11 init-mode team commits nothing', (t) => {
  const root = repo(t);
  init.write(root, {});
  const local = read(root, '.claude/settings.local.json');
  const head = git(root, 'rev-parse', 'HEAD');
  const res = cli(t, root, 'init-mode', 'team');
  assert.equal(res.code, 0, res.err);
  const report = JSON.parse(res.out);
  assert.deepEqual(Object.keys(report).sort(), ['created', 'notes', 'proposed', 'review', 'unchanged', 'updated']);
  assert.equal(git(root, 'rev-parse', 'HEAD'), head);
  assert.equal(git(root, 'diff', '--cached', '--name-only'), '');
  assert.equal(read(root, '.claude/settings.local.json'), local);
  for (const rel of ['.factory/.gitignore', '.factory/CHARTER.md', '.factory/factory.yaml', '.factory/decisions/.gitkeep', '.factory/sandbox/Dockerfile', 'AGENTS.md', 'CLAUDE.md', '.claude/settings.json']) {
    assert.ok(report.review.includes(rel), rel);
  }
  assert.deepEqual([...report.review].sort(), untracked(root));
  assert.match(read(root, '.factory/.gitignore'), /^!ROUTINES\.md$/m);
  assert.match(read(root, '.factory/.gitignore'), /^!factory-headless\.sh$/m);
  assert.deepEqual(denies(root, '.claude/settings.json'), DENY);
});

test('B-12 init-mode team refuses or does nothing', (t) => {
  const team = repo(t);
  init.write(team, { mode: 'team' });
  for (const root of [team, legacy(t)]) {
    const before = snapshot(root);
    const report = init.initTeam(root);
    assert.deepEqual([report.created, report.updated, report.review], [[], [], []]);
    assert.ok(report.notes.includes('already in team mode'));
    assert.deepEqual(snapshot(root), before);
  }

  const none = repo(t);
  const refused = cli(t, none, 'init-mode', 'team');
  assert.deepEqual([refused.code, refused.err.trim()], [1, 'no factory setup here; run init first']);
  assert.equal(has(none, '.factory'), false);

  const hidden = repo(t);
  write(hidden, '.gitignore', 'node_modules/\n.factory/\n');
  commit(hidden);
  init.write(hidden, {});
  const before = snapshot(hidden);
  assert.throws(() => init.initTeam(hidden), {
    message: '.factory is still ignored by .gitignore:2 ".factory/"; remove that rule and run init-mode team again',
  });
  assert.deepEqual(snapshot(hidden), before);
});

test('B-13 config paths in each layout and from a worktree', (t) => {
  const expect = (root, mode, charter, decisions) => ({
    mode,
    charter: path.join(root, charter),
    config: path.join(root, '.factory/factory.yaml'),
    decisions: path.join(root, decisions),
    protected: [charter, '.factory/factory.yaml', '.factory/.gitignore', '.factory/current'],
  });
  const paths = (root, cwd = root) => {
    const res = cli(t, cwd, 'config', 'paths');
    assert.equal(res.code, 0, res.err);
    return JSON.parse(res.out);
  };
  const own = repo(t);
  init.write(own, {});
  assert.deepEqual(paths(own), expect(own, 'private', '.factory/CHARTER.md', '.factory/decisions'));
  git(own, 'worktree', 'add', '-q', '-b', 'w', '.factory/worktrees/w');
  assert.deepEqual(paths(own, file(own, '.factory/worktrees/w')), expect(own, 'private', '.factory/CHARTER.md', '.factory/decisions'));
  const old = legacy(t);
  assert.deepEqual(paths(old), expect(old, 'team', 'docs/factory/CHARTER.md', 'docs/factory/decisions'));
  const none = repo(t);
  assert.deepEqual(paths(none), expect(none, 'team', '.factory/CHARTER.md', '.factory/decisions'));
});

test('B-14 doctor prints mode and fails on two charters', (t) => {
  const root = repo(t);
  init.write(root, { purpose: 'x' });
  const lines = () => {
    const res = cli(t, root, 'doctor');
    return { code: res.code, lines: res.out.split('\n') };
  };
  const clean = lines();
  assert.ok(clean.lines.includes('ok    mode: private'), clean.lines.join('\n'));
  assert.ok(clean.lines.includes(`ok    charter: ${file(root, '.factory/CHARTER.md')}`), clean.lines.join('\n'));
  write(root, '.factory/CHARTER.md', 'TODO: purpose\n');
  assert.ok(lines().lines.some((l) => l.startsWith('FAIL  charter: ')));
  write(root, 'docs/factory/CHARTER.md', '# Charter\n');
  const two = lines();
  assert.ok(two.lines.includes('FAIL  charter: two charters: .factory/CHARTER.md and docs/factory/CHARTER.md; keep one'), two.lines.join('\n'));
  assert.equal(two.code, 2);
  assert.ok(init.doctor(legacy(t)).checks.some((c) => c.name === 'mode' && c.detail === 'team'));
});

test('B-15 run new refuses without policy', (t) => {
  const root = repo(t);
  const refused = (what, rel) => {
    const res = cli(t, root, 'run', 'new', '--task', 'x');
    assert.deepEqual([res.code, res.err.trim()], [2, `no factory ${what} at ${file(root, rel)}; run init first`]);
    assert.deepEqual(runs.listRuns(root), []);
    assert.equal(has(root, '.factory/current'), false);
  };
  refused('config', '.factory/factory.yaml');
  write(root, '.factory/factory.yaml', 'execution: { mode: host }\n');
  refused('charter', '.factory/CHARTER.md');

  write(root, '.factory/factory.yaml', 'execution: { mode: host }\nlimits: { review_queue_max: 0 }\n');
  assert.match(cli(t, root, 'run', 'new', '--task', 'x').err, /^STOP: review_queue_full/);

  write(root, '.factory/factory.yaml', 'execution: { mode: host }\n');
  write(root, '.factory/CHARTER.md', '# Charter\n');
  assert.equal(cli(t, root, 'run', 'new', '--task', 'x').code, 0);
});

test('B-15 revise --pr refuses to rebuild a run without policy', (t) => {
  const root = repo(t);
  const bin = tmp(t, 'gh-');
  const pr = { url: 'https://example.invalid/pr/1', title: 'x', body: '', headRefName: 'factory/x', baseRefName: 'main', isCrossRepository: false };
  write(bin, 'gh', `#!/bin/sh\necho '${JSON.stringify(pr)}'\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const res = spawnSync(process.execPath, [BIN, 'revise', '--pr', '1'], { cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.deepEqual([res.status, res.stderr.trim()], [2, `no factory config at ${file(root, '.factory/factory.yaml')}; run init first`]);
  assert.deepEqual(runs.listRuns(root), []);
});

const merge = (root) => handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command: 'gh pr merge 1' } }).code;

test('B-16 guards follow the .factory folder', (t) => {
  const root = repo(t);
  assert.equal(merge(root), 0);
  fs.mkdirSync(file(root, '.factory'));
  assert.equal(merge(root), 2);
  const edit = handleHook('PreToolUse', { cwd: root, tool_name: 'Write', tool_input: { file_path: file(root, '.factory/CHARTER.md') } });
  assert.equal(edit.code, 2);

  const before = process.env.FACTORY_HOME;
  t.after(() => { if (before === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = before; });
  process.env.FACTORY_HOME = file(root, '.factory');
  write(root, '.factory/projects.json', '{}');
  assert.equal(merge(root), 0, 'the user-level registry folder is not a factory');
  write(root, '.factory/CHARTER.md', '# Charter\n');
  assert.equal(merge(root), 2);
  fs.rmSync(file(root, '.factory/CHARTER.md'));
  write(root, '.factory/factory.yaml', '');
  assert.equal(merge(root), 2);
});

test('B-17 new policy files are protected', (t) => {
  const root = repo(t);
  init.write(root, {});
  for (const rel of ['.factory/CHARTER.md', '.factory/.gitignore', '.factory/factory.yaml', 'docs/factory/CHARTER.md']) {
    for (const prefix of ['', '.factory/worktrees/r1/']) {
      const target = `${prefix}${rel}`;
      assert.equal(guardPath(file(root, target), root), 'the charter and factory config are human-owned', target);
      for (const command of [`echo x > ${target}`, `sed -i s/a/b/ ${target}`, `rm ${target}`, `cp /tmp/x ${target}`]) {
        assert.equal(guardCommand(command, { cwd: root }), 'the charter and factory config are human-owned', command);
      }
      for (const command of [`cat ${target}`, `cp ${target} /tmp/copy`]) assert.equal(guardCommand(command, { cwd: root }), null, command);
    }
  }
});

test('B-17 copying into a policy folder is protected', (t) => {
  const root = repo(t);
  init.write(root, {});
  const owned = 'the charter and factory config are human-owned';
  for (const command of [
    'cp /tmp/CHARTER.md .factory/', 'cp /tmp/CHARTER.md .factory', 'cp /tmp/factory.yaml ./.factory/.', 'cp a.txt /tmp/factory.yaml .factory/',
    'cp docs/factory/CHARTER.md .factory/', 'mv /tmp/CHARTER.md .factory/', 'mv /tmp/factory.yaml .factory', 'git mv docs/factory/CHARTER.md .factory/',
    'cp -t .factory /tmp/CHARTER.md', 'mv -t .factory/ a /tmp/.gitignore', 'cp --target-directory=.factory /tmp/CHARTER.md', 'cp -t.factory /tmp/CHARTER.md',
    'install -m 644 /tmp/CHARTER.md .factory/', 'ln -sf /tmp/factory.yaml .factory/', 'rsync -a /tmp/CHARTER.md .factory/', 'rsync -a /tmp/policy/ .factory/',
    'cp /tmp/policy/* .factory/', 'cp -R /tmp/policy/. .factory', 'cp /tmp/CHARTER.md docs/factory/', 'cp -r /tmp/x/.factory .',
    `cp /tmp/CHARTER.md ${root}/.factory/`, 'cp /tmp/CHARTER.md .factory/worktrees/r1/.factory/', 'cp /tmp/CHARTER.md .factory/ 2>/dev/null',
    'cp /tmp/CHARTER.md .factory/ > /tmp/log', 'find /tmp/p -type f | xargs cp -t .factory',
  ]) assert.equal(guardCommand(command, { cwd: root }), owned, command);
  assert.equal(guardCommand('cp /tmp/run.json .factory/runs/r1/', { cwd: root }), 'run state is changed only through factoryctl');
  for (const command of [
    'mv notes.md .factory/', 'cp notes.md .factory', 'cp .factory/CHARTER.md /tmp/', 'cp -t /tmp .factory/factory.yaml', 'cp -r .factory /tmp/backup/',
    'rsync -a .factory/ /tmp/backup/', 'cp /tmp/*.txt .factory/', 'cp -r /tmp/sandbox/ .factory/sandbox/', 'install -m 644 a.txt .factory/sandbox/', 'npm install yaml',
  ]) assert.equal(guardCommand(command, { cwd: root }), null, command);
});

test('B-12 an interrupted init-mode team is finished by running it again', (t) => {
  const lib = new URL('../lib/init.mjs', import.meta.url).href;
  // Stops the process right after its n-th file write, as a crash would.
  const script = `import fs from 'node:fs';
    const rename = fs.renameSync; let left = Number(process.argv[2]);
    fs.renameSync = (a, b) => { rename(a, b); if (!--left) process.exit(9); };
    (await import(${JSON.stringify(lib)})).initTeam(process.argv[1]);`;
  let crashes = 0;
  for (let n = 1; ; n++) {
    const root = repo(t);
    init.write(root, {});
    const res = spawnSync(process.execPath, ['--input-type=module', '-e', script, root, String(n)], { encoding: 'utf8' });
    if (res.status === 0) break;
    assert.equal(res.status, 9, res.stderr);
    crashes++;
    init.initTeam(root);
    for (const rel of ['AGENTS.md', 'CLAUDE.md']) assert.ok(has(root, rel), `${rel} after write ${n}`);
    assert.deepEqual(denies(root, '.claude/settings.json'), DENY);
    assert.ok(init.initTeam(root).notes.includes('already in team mode'), `write ${n}`);
  }
  assert.ok(crashes >= 4);

  // A rule that hides the config still restores the private setup after a crash.
  const hidden = repo(t);
  init.write(hidden, {});
  spawnSync(process.execPath, ['--input-type=module', '-e', script, hidden, '1'], { encoding: 'utf8' });
  write(hidden, '.gitignore', '.factory/\n');
  assert.throws(() => init.initTeam(hidden), /still ignored by \.gitignore:1/);
  assert.equal(read(hidden, '.factory/.gitignore'), '*\n');
  assert.equal(has(hidden, 'AGENTS.md'), false);
});

test('B-09 run new --unattended is refused in a private setup', (t) => {
  const own = repo(t);
  init.write(own, {});
  const res = cli(t, own, 'run', 'new', '--task', 'x', '--unattended');
  assert.deepEqual([res.code, res.err.trim()], [2, 'unattended runs need team mode: CI and cron cannot see private files']);
  assert.deepEqual(runs.listRuns(own), []);
  assert.equal(cli(t, own, 'run', 'new', '--task', 'x').code, 0);
  const team = repo(t);
  init.write(team, { mode: 'team' });
  assert.equal(cli(t, team, 'run', 'new', '--task', 'x', '--unattended').code, 0);
});

test('B-18 deleting the factory is denied', (t) => {
  const root = repo(t);
  const folder = 'deleting .factory would remove the factory policy and run data; only a human may do that';
  const clean = 'git clean with -x or -X would delete ignored factory files; only a human may do that';
  for (const command of ['rm -rf .factory', 'rm -r .factory/', 'rm -rf .factory/*', 'mv .factory /tmp', 'rm -rf ./.factory',
    `rm -rf "${root}/.factory"`, 'cd x && /bin/rm -rf .factory 2>/dev/null', 'mv .factory /tmp 2>/dev/null', 'rm -rf build .factory', 'mv -t /tmp .factory']) {
    assert.equal(guardCommand(command, { cwd: root }), folder, command);
  }
  for (const command of ['git clean -fdx', 'git clean -X -f', 'git -C . clean -xdf', 'git -c core.quotepath=false clean -dfX']) {
    assert.equal(guardCommand(command, { cwd: root }), clean, command);
  }
  for (const command of ['git clean -fd', 'rm -rf .factory/cache', 'ls .factory', 'mv notes.md .factory/', 'git clean -fd -- -x', 'git log --grep clean -x']) {
    assert.equal(guardCommand(command, { cwd: root }), null, command);
  }
});

test('B-17 wildcard, brace and find deletes of policy are denied', (t) => {
  const root = repo(t);
  init.write(root, {});
  for (const command of [
    'rm -f .factory/*.md', 'rm -rf .factory/{CHARTER.md,cache}', 'mv .factory/*.yaml /tmp', 'find .factory -delete', 'rm -rf .factory/decisions',
    'rm -r .factory/decisions/', 'rm .factory/decisions/ADR-1.md', 'rm -f .factory/decisions/*', 'mv .factory/decisions /tmp', 'rm -rf .factory/sandbox',
    'rm .factory/sandbox/Docker*', 'rm -rf .factory/c*', 'rm -f .factory/{*,.*}', 'rm -rf .fact*', 'rm -rf .*', 'rm -rf .factory{,.bak}', 'rm -rf .factory/{cache,decisions}',
    `rm -f ${root}/.factory/*.md`, 'find .factory -name "*.md" -delete', 'find .factory/decisions -type f -exec rm {} \\;', `find ${root}/.factory -delete`,
    'find docs/factory -delete', 'rm -rf docs/factory/decisions', 'rm -f docs/factory/*.md', 'mv -t /tmp .factory/*.yaml', 'unlink .factory/decisions/ADR-1.md',
  ]) assert.ok(guardCommand(command, { cwd: root }), command);
  for (const command of [
    'rm -rf .factory/cache', 'rm -rf .factory/cache/*', 'rm -f .factory/cache/{a,b}', 'rm .factory/worktrees/r1/*.log', 'rm -rf .factory/worktrees/r1/{dist,build}',
    'rm -rf .factory/worktrees/r1/docs/*', 'mv .factory/cache/a /tmp', 'find .factory/worktrees/r1 -name "*.pyc" -delete', 'find .factory/cache -delete',
    'find .factory -name "*.log"', 'find . -name "*.tmp" -delete', 'rm -f src/*.md', 'rm -rf *', 'rm -f .*.swp', 'rm .factory/sandbox/Dockerfile.factory-proposed',
    'mv notes.md .factory/decisions/', 'cat .factory/decisions/*', 'ls .factory/{decisions,sandbox}',
  ]) assert.equal(guardCommand(command, { cwd: root }), null, command);
});

test('B-12 init-mode team with unreadable Claude settings writes nothing', (t) => {
  const root = repo(t);
  init.write(root, {});
  write(root, '.claude/settings.json', '{ not json');
  const before = snapshot(root);
  assert.throws(() => init.initTeam(root), /cannot read .*settings\.json/);
  assert.deepEqual(snapshot(root), before);
});

test('B-19 charter path reaches prompts and sessions', (t) => {
  const root = repo(t);
  init.write(root, {});
  const run = runs.newRun(root, { task: 'x', arch: false });
  const next = runs.nextAction(root, run);
  assert.equal(next.charter, file(root, '.factory/CHARTER.md'));
  assert.equal(next.config, file(root, '.factory/factory.yaml'));

  for (const harness of ['claude', 'antigravity']) {
    const dist = path.join(REPO, 'dist', harness);
    const prompts = fs.readdirSync(dist, { recursive: true }).filter((f) => /^(skills|agents|rules)\/.*\.md$/.test(f));
    assert.ok(prompts.length > 10);
    for (const f of prompts) assert.doesNotMatch(read(dist, f), /docs\/factory/, `${harness}/${f}`);
    const name = (n) => (harness === 'claude' ? n : `factory-${n}`);
    for (const skill of ['run', 'triage', 'tune']) assert.match(read(dist, `skills/${name(skill)}/SKILL.md`), /config paths|`charter`/, skill);
  }
  assert.match(read(REPO, 'dist/antigravity/rules/factory-guardrails.md'), /`\.factory\/`/);

  const start = (cwd, harness) => handleHook('SessionStart', { cwd, workspacePaths: [cwd] }, harness);
  const context = JSON.parse(start(root).stdout).hookSpecificOutput;
  assert.equal(context.hookEventName, 'SessionStart');
  assert.ok(context.additionalContext.includes(file(root, '.factory/CHARTER.md')));
  assert.match(context.additionalContext, /Never merge, approve or mark a pull request ready/);
  assert.equal(start(root, 'antigravity').stdout, '{}');
  const team = repo(t);
  init.write(team, { mode: 'team' });
  assert.equal(start(team).stdout, '');
  assert.equal(start(repo(t)).stdout, '');
});

/** A team setup with a run in implement, on committed policy. */
function implementing(t) {
  const root = repo(t);
  init.write(root, { ...HOST, mode: 'team' });
  commit(root);
  const run = runs.newRun(root, { task: 'feature', arch: false });
  claim(root, run);
  runs.startStage(root, run, 'implement');
  return { root, run };
}

test('B-20 worktree edit of the new charter is refused', (t) => {
  for (const rel of ['.factory/CHARTER.md', '.factory/factory.yaml', '.factory/.gitignore', 'docs/factory/CHARTER.md']) {
    const { root, run } = implementing(t);
    write(run.worktree, rel, '# changed\n');
    runGates(root, 'full', run, { echo: false });
    assert.throws(() => runs.endStage(root, run, 'implement'), { message: `cannot mark implement ok: the change edits human-owned files: ${rel}` });
  }
  const { root, run } = implementing(t);
  write(run.worktree, '.factory/decisions/ADR-x.md', 'line\n'.repeat(5000));
  git(run.worktree, 'add', '-A');
  assert.equal(runs.diffLines(run, { paths: { tests: [], generated: [] } }), 0);
});

const ADR = '# ADR\n\n## Status\n\nProposed\n\n## Context\n\nkeep me\n';

/** A run with a decision the human approved, claimed. */
function decided(root) {
  const run = runs.newRun(root, { task: 'Add a queue', arch: true });
  write(runs.runDir(root, run.id), 'arch/ADR.md', ADR);
  runs.requestGate(root, run, 'architect');
  runs.decideGate(root, run.id, 'architect', 'approve');
  const base = run.base;
  return { run: claim(root, run), base };
}

test('B-21 private ADR is stored and not committed', (t) => {
  const own = repo(t);
  init.write(own, {});
  const old = repo(t);
  write(old, 'docs/factory/CHARTER.md', '# Charter\n');
  write(old, 'docs/factory/decisions/ADR-0003-earlier.md', 'x');
  commit(old);
  write(old, '.factory/factory.yaml', 'execution: { mode: host }\n');
  write(old, '.factory/.gitignore', '*\n');
  for (const [root, rel] of [[own, (id) => `.factory/decisions/ADR-${id}.md`], [old, () => 'docs/factory/decisions/ADR-0004-add-a-queue.md']]) {
    const { run, base } = decided(root);
    assert.equal(run.adr, file(root, rel(run.id)));
    assert.match(fs.readFileSync(run.adr, 'utf8'), /## Status\n\nAccepted: approved by a human/);
    assert.equal(has(run.worktree, rel(run.id)), false);
    assert.equal(run.base, base);
    assert.equal(git(run.worktree, 'rev-parse', 'HEAD'), base);
    assert.equal(git(run.worktree, 'status', '--porcelain'), '');
  }
});

test('B-22 team ADR is committed', (t) => {
  const own = repo(t);
  init.write(own, { mode: 'team' });
  commit(own);
  for (const [root, rel] of [[own, (id) => `.factory/decisions/ADR-${id}.md`], [legacy(t), () => 'docs/factory/decisions/ADR-0001-add-a-queue.md']]) {
    const { run, base } = decided(root);
    assert.equal(run.adr, rel(run.id));
    assert.notEqual(run.base, base);
    assert.equal(git(run.worktree, 'show', '--name-only', '--format=', 'HEAD'), rel(run.id));
  }
});

test('B-23 init and pr skill instructions', () => {
  const init = read(REPO, 'src/skills/init/SKILL.md');
  assert.match(init, /private.*or.*team/i);
  assert.match(init, /default.*private|private.*\(default\)/i);
  assert.match(init, /Before writing team mode[\s\S]*AGENTS\.md[\s\S]*CLAUDE\.md[\s\S]*\.claude\/settings\.json[\s\S]*ask/i);
  assert.match(init, /`mode`/);
  const pr = read(REPO, 'src/skills/pr/SKILL.md');
  assert.match(pr, /private[\s\S]*text[\s\S]*PR body[\s\S]*link or path/i);
  assert.match(read(REPO, 'src/skills/pr/references/pr-template.md'), /private/i);
});
