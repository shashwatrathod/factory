import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { FactoryError, git, sh, assetDir, writeFile, readJson, writeJson } from './util.mjs';
import { TIERS, loadConfig, configPath } from './config.mjs';
import { dockerAvailable } from './sandbox.mjs';
import { priceTable } from './pricing.mjs';
import {
  CHARTER, CONFIG, IGNORE, LEGACY_CHARTER, agentsSection, charterRel, decisionsRel, hidingRule, ignoreRuntime,
  isLegacy, isSetUp, modeOf, UNATTENDED_NEEDS_TEAM,
} from './layout.mjs';

const has = (root, f) => fs.existsSync(path.join(root, f));
const read = (root, f) => (has(root, f) ? fs.readFileSync(path.join(root, f), 'utf8') : '');

export const LABELS = ['triage', 'ready-to-implement', 'ready-to-spec', 'needs-info', 'in-progress', 'awaiting-review'];

function nodeProfile(root) {
  const pkg = readJson(path.join(root, 'package.json'), {});
  const s = pkg.scripts || {};
  const pm = has(root, 'pnpm-lock.yaml') ? 'pnpm' : has(root, 'yarn.lock') ? 'yarn' : 'npm';
  const run = (name) => (s[name] ? `${pm} run ${name}` : '');
  const install = pm === 'npm' ? (has(root, 'package-lock.json') ? 'npm ci' : 'npm install --no-package-lock')
    : `corepack enable && ${pm} install --frozen-lockfile`;
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length;
  return {
    stack: 'node',
    package_manager: pm,
    commands: {
      types: run('typecheck') || run('types') || (has(root, 'tsconfig.json') ? 'npx --no-install tsc --noEmit' : ''),
      lint: run('lint'),
      test: s.test ? `${pm} test` : '',
      build: run('build'),
      audit: has(root, 'package-lock.json') ? 'npm audit --audit-level=high' : '',
    },
    sandbox: { deps_command: deps ? install : '', cache_paths: deps ? ['/workspace/node_modules', '/root/.npm'] : [], env: {} },
  };
}

function pythonProfile(root) {
  const text = read(root, 'pyproject.toml') + read(root, 'requirements.txt') + read(root, 'requirements-dev.txt');
  const reqs = ['requirements.txt', 'requirements-dev.txt'].filter((f) => has(root, f)).map((f) => `-r ${f}`);
  const what = reqs.length ? reqs.join(' ') : has(root, 'pyproject.toml') ? '.' : '';
  return {
    stack: 'python',
    package_manager: 'pip',
    commands: {
      types: /\bmypy\b/.test(text) ? 'mypy .' : /\bpyright\b/.test(text) ? 'pyright' : '',
      lint: /\bruff\b/.test(text) ? 'ruff check .' : /\bflake8\b/.test(text) ? 'flake8' : '',
      test: /\bpytest\b/.test(text) || has(root, 'pytest.ini') ? 'pytest -q' : 'python -m unittest -q',
      build: '',
      audit: '',
    },
    sandbox: {
      deps_command: what ? `python -m venv /deps/venv && /deps/venv/bin/pip install ${what}` : '',
      cache_paths: what ? ['/deps', '/root/.cache/pip'] : [],
      env: what ? { PATH: '/deps/venv/bin:/usr/local/bin:/usr/bin:/bin' } : {},
    },
  };
}

const PROFILES = {
  go: () => ({
    stack: 'go', package_manager: 'go',
    commands: { types: 'go build ./...', lint: 'go vet ./...', test: 'go test ./...', build: 'go build ./...', audit: '' },
    sandbox: { deps_command: 'go mod download', cache_paths: ['/go/pkg/mod', '/root/.cache/go-build'], env: {} },
  }),
  rust: () => ({
    stack: 'rust', package_manager: 'cargo',
    commands: { types: 'cargo check --all-targets --offline', lint: 'cargo clippy --offline -- -D warnings', test: 'cargo test --offline', build: 'cargo build --offline', audit: '' },
    sandbox: { deps_command: 'cargo fetch', cache_paths: ['/usr/local/cargo/registry', '/workspace/target'], env: {} },
  }),
  java: (root) => {
    const maven = has(root, 'pom.xml');
    const gradle = has(root, 'gradlew') ? './gradlew' : 'gradle';
    return {
      stack: 'java', package_manager: maven ? 'maven' : 'gradle',
      commands: maven
        ? { types: 'mvn -o -q compile', lint: '', test: 'mvn -o -q test', build: 'mvn -o -q package -DskipTests', audit: '' }
        : { types: `${gradle} --offline compileJava`, lint: '', test: `${gradle} --offline test`, build: `${gradle} --offline assemble`, audit: '' },
      sandbox: {
        deps_command: maven ? 'mvn -q dependency:go-offline' : `${gradle} dependencies`,
        cache_paths: maven ? ['/root/.m2'] : ['/root/.gradle'], env: {},
      },
    };
  },
};

export function scan(root) {
  let profile;
  if (has(root, 'package.json')) profile = nodeProfile(root);
  else if (has(root, 'pyproject.toml') || has(root, 'requirements.txt') || has(root, 'setup.py')) profile = pythonProfile(root);
  else if (has(root, 'go.mod')) profile = PROFILES.go();
  else if (has(root, 'Cargo.toml')) profile = PROFILES.rust();
  else if (['pom.xml', 'build.gradle', 'build.gradle.kts'].some((f) => has(root, f))) profile = PROFILES.java(root);
  else profile = { stack: 'generic', package_manager: null, commands: { types: '', lint: '', test: has(root, 'Makefile') ? 'make test' : '', build: '', audit: '' }, sandbox: { deps_command: '', cache_paths: [], env: {} } };

  const workflows = path.join(root, '.github', 'workflows');
  const required = ['types', 'test'].filter((g) => profile.commands[g]);
  return {
    ...profile,
    required: required.includes('test') ? required : [...required, 'test'],
    is_git: git(root, ['rev-parse', '--is-inside-work-tree'], { allowFail: true }) === 'true',
    has_commit: git(root, ['rev-parse', 'HEAD'], { allowFail: true }) !== null,
    remote: git(root, ['remote', 'get-url', 'origin'], { allowFail: true }),
    gh_authenticated: sh('gh', ['auth', 'status'], { timeout: 15000 }).status === 0,
    docker_available: dockerAvailable(),
    ci_files: fs.existsSync(workflows) ? fs.readdirSync(workflows) : [],
    existing: ['AGENTS.md', 'CLAUDE.md', CHARTER, LEGACY_CHARTER, CONFIG, '.claude/settings.json', LOCAL_SETTINGS].filter((f) => has(root, f)),
  };
}

const template = (name) => fs.readFileSync(path.join(assetDir('templates'), name), 'utf8');
const fill = (text, vars) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : `{{${k}}}`));
const bullets = (list, empty) => (list?.length ? list.map((x) => `- \`${x}\``).join('\n') : empty);

const BEGIN = '<!-- factory:begin -->';
const END = '<!-- factory:end -->';

/** Never overwrites: a new file is created, an existing one is left alone and a proposal written beside it. */
function createOrPropose(root, rel, content, report) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    writeFile(file, content);
    report.created.push(rel);
  } else if (fs.readFileSync(file, 'utf8') === content) report.unchanged.push(rel);
  else {
    writeFile(`${file}.factory-proposed`, content);
    report.proposed.push(`${rel}.factory-proposed`);
  }
}

/** Adds or refreshes a marked block, leaving the rest of the file untouched. */
function upsertBlock(root, rel, block, report) {
  const file = path.join(root, rel);
  const old = read(root, rel);
  const wrapped = `${BEGIN}\n${block.trim()}\n${END}`;
  const next = old.includes(BEGIN)
    ? old.replace(new RegExp(`${BEGIN}[\\s\\S]*?${END}`), () => wrapped)
    : `${old}${old && !old.endsWith('\n') ? '\n' : ''}${old ? '\n' : ''}${wrapped}\n`;
  if (next === old) return report.unchanged.push(rel);
  writeFile(file, next);
  report[old ? 'updated' : 'created'].push(rel);
}

function appendLines(root, rel, lines, report) {
  const old = read(root, rel);
  const missing = lines.filter((l) => !old.split('\n').includes(l));
  if (!missing.length) return report.unchanged.push(rel);
  writeFile(path.join(root, rel), `${old}${old && !old.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
  report[old ? 'updated' : 'created'].push(rel);
}

function claudeSettings(root, rel, report) {
  const settings = readJson(path.join(root, rel), {});
  const deny = [`Edit(${charterRel(root)})`, `Edit(${CONFIG})`, 'Bash(gh pr merge:*)'];
  const existing = settings.permissions?.deny || [];
  const missing = deny.filter((d) => !existing.includes(d));
  if (!missing.length) return report.unchanged.push(rel);
  const created = !has(root, rel);
  writeJson(path.join(root, rel), { ...settings, permissions: { ...settings.permissions, deny: [...existing, ...missing] } });
  report[created ? 'created' : 'updated'].push(rel);
}

const LOCAL_SETTINGS = '.claude/settings.local.json';

/** The same rules for one checkout only. The file is excluded from Git before it is written. */
function localSettings(root, report) {
  if (git(root, ['ls-files', '--error-unmatch', LOCAL_SETTINGS], { allowFail: true }) !== null) {
    report.notes.push(`${LOCAL_SETTINGS} is tracked by Git, so the safety rules were not added to it`);
    return;
  }
  if (git(root, ['check-ignore', '-q', LOCAL_SETTINGS], { allowFail: true }) === null) {
    const exclude = path.resolve(root, git(root, ['rev-parse', '--git-path', 'info/exclude']));
    appendLines(root, path.relative(root, exclude), [LOCAL_SETTINGS], report);
  }
  claudeSettings(root, LOCAL_SETTINGS, report);
}

/** What team mode commits. Everything else in `.factory/`, known or not, stays out of Git. */
const TEAM_IGNORE = [
  '# Factory: only the policy files are committed. Everything else here stays local.',
  '*', '!.gitignore', '!CHARTER.md', '!factory.yaml', '!decisions/', '!decisions/**', '!sandbox/', '!sandbox/**',
  '!ROUTINES.md', '!factory-headless.sh', '',
].join('\n');
const IGNORE_FILES = { private: '*\n', team: TEAM_IGNORE };
// The team rules while `init-mode team` is still working, so that a rerun after a crash knows to finish.
const UNFINISHED_IGNORE = `${TEAM_IGNORE}# init-mode team did not finish: run it again.\n`;

/** The files team mode shares with everyone who clones the repository. */
function sharedFiles(root, tier, report) {
  upsertBlock(root, 'AGENTS.md', agentsSection(root, tier), report);
  if (!/^@AGENTS\.md$/m.test(read(root, 'CLAUDE.md'))) appendLines(root, 'CLAUDE.md', ['@AGENTS.md'], report);
  claudeSettings(root, '.claude/settings.json', report);
}

const newReport = () => ({ created: [], updated: [], unchanged: [], proposed: [], notes: [] });

/** A new setup is private unless team is asked for; an existing one keeps its mode. Throws before anything is written. */
function chooseMode(root, existing, answers) {
  const asked = answers.mode;
  if (asked !== undefined && !Object.keys(IGNORE_FILES).includes(asked)) throw new FactoryError('mode must be one of private, team');
  const mode = existing ? modeOf(root) : asked || 'private';
  if (asked === 'private' && mode === 'team') throw new FactoryError('this repository is already set up in team mode; going back to private is manual');
  if (asked === 'team' && mode === 'private') throw new FactoryError('this repository is set up in private mode; run init-mode team');
  if (answers.unattended && mode === 'private') throw new FactoryError(UNATTENDED_NEEDS_TEAM);
  return mode;
}

/** Written before any other file in `.factory/`, so a half-finished private setup never shows in `git status`. */
function writeIgnore(root, mode, existing, report) {
  const old = read(root, IGNORE);
  // Left over from a setup that stopped half way: still ours, so the mode asked for now wins.
  if (!existing && old !== IGNORE_FILES[mode] && Object.values(IGNORE_FILES).includes(old)) {
    writeFile(path.join(root, IGNORE), IGNORE_FILES[mode]);
    report.updated.push(IGNORE);
  } else createOrPropose(root, IGNORE, IGNORE_FILES[mode], report);
}

/** Writes the factory files from the user's answers. Safe to run again. */
export function write(root, answers = {}) {
  const found = scan(root);
  if (!found.is_git) throw new FactoryError('not a git repository; run `git init` and make a first commit');
  const tier = answers.tier || 'greenfield';
  if (!TIERS.includes(tier)) throw new FactoryError(`tier must be one of ${TIERS.join(', ')}`);
  const commands = { ...found.commands, ...answers.commands };
  const required = answers.required || found.required;
  const paths = {
    protected: answers.protected_paths || [],
    load_bearing: answers.load_bearing_paths || [],
  };
  const limit = answers.review_queue_max ?? 3;
  const execution = answers.execution_mode || 'docker';
  const existing = isSetUp(root);
  const mode = chooseMode(root, existing, answers);
  const legacy = isLegacy(root);
  const report = newReport();

  const config = {
    version: 1,
    tier,
    execution: { mode: execution },
    limits: { review_queue_max: limit, ...answers.limits },
    paths: { ...paths, ...(answers.test_paths ? { tests: answers.test_paths } : {}) },
    gates: { required, commands },
    sandbox: found.sandbox,
    ...(answers.stop_conditions ? { stop_conditions: answers.stop_conditions } : {}),
    ...(answers.architecture === 'never' ? { pipeline: [{ id: 'triage', skill: 'triage' }, { id: 'architect', skill: 'architect', enabled: false }] } : {}),
  };
  const header = '# Factory configuration for this repository. Human-owned: agents do not edit it.\n' +
    '# Only overrides are needed; see the plugin docs/CONFIG.md for every key.\n';

  if (!legacy) writeIgnore(root, mode, existing, report);
  createOrPropose(root, CONFIG, header + YAML.stringify(config), report);
  createOrPropose(root, charterRel(root), fill(template('CHARTER.md'), {
    tier,
    purpose: answers.purpose || 'TODO: one paragraph on what this repository is for.',
    protected: bullets(paths.protected, '- None listed.'),
    load_bearing: bullets(paths.load_bearing, '- None listed.'),
    required: required.join(', '),
    test_condition: answers.test_condition || 'Every behaviour in the spec has a test that fails without the change.',
    stop_condition: answers.stop_condition || 'Stop and ask when the task is ambiguous or the charter does not cover it.',
    review_queue_max: String(limit),
  }), report);
  createOrPropose(root, '.factory/sandbox/Dockerfile', template(`sandbox/${found.stack}.Dockerfile`), report);
  createOrPropose(root, '.factory/sandbox/compose.yaml.example', template('sandbox/compose.yaml'), report);
  // A private legacy setup gets no new file under docs/, which Git would show.
  if (!(legacy && mode === 'private')) createOrPropose(root, `${decisionsRel(root)}/.gitkeep`, '', report);
  ignoreRuntime(root, 'runs', 'worktrees', 'cache');
  if (mode === 'private') localSettings(root, report);
  else {
    sharedFiles(root, tier, report);
    if (legacy) appendLines(root, '.gitignore', ['.factory/runs/', '.factory/worktrees/', '.factory/cache/', '.factory/current', '.factory/dashboard.json', '.factory/ledger.jsonl', '.factory/spawns.jsonl', '.factory/agents.jsonl'], report);
    const hidden = hidingRule(root);
    if (hidden) report.notes.push(`.factory is still ignored by ${hidden}; remove that rule so the policy files can be committed`);
  }

  if (answers.unattended) {
    const script = legacy ? 'scripts/factory-headless.sh' : '.factory/factory-headless.sh';
    for (const [src, dest] of [
      ['unattended/factory-triage.yml', '.github/workflows/factory-triage.yml'],
      ['unattended/factory-pr.yml', '.github/workflows/factory-pr.yml'],
      ['unattended/ROUTINES.md', legacy ? 'docs/factory/ROUTINES.md' : '.factory/ROUTINES.md'],
      ['unattended/factory-headless.sh', script],
    ]) createOrPropose(root, dest, fill(template(src), { script }), report);
  }
  return report;
}

/** Turns a private setup into a team one. It writes files and lists them for review; it stages and commits nothing. */
export function initTeam(root) {
  if (!isSetUp(root)) throw new FactoryError('no factory setup here; run init first');
  const report = newReport();
  const unfinished = read(root, IGNORE) === UNFINISHED_IGNORE;
  if (!unfinished && modeOf(root) === 'team') {
    report.notes.push('already in team mode');
    return { ...report, review: [] };
  }
  const { tier } = loadConfig(root);
  readJson(path.join(root, '.claude/settings.json'), {}); // unreadable settings stop it before the first write
  const file = path.join(root, IGNORE);
  const old = unfinished ? IGNORE_FILES.private : fs.existsSync(file) ? read(root, IGNORE) : null;
  // The team rules go in first: if another rule still hides the config, nothing shared may change.
  writeFile(file, UNFINISHED_IGNORE);
  try {
    const hidden = hidingRule(root);
    if (hidden) throw new FactoryError(`.factory is still ignored by ${hidden}; remove that rule and run init-mode team again`);
    sharedFiles(root, tier, report);
    createOrPropose(root, `${decisionsRel(root)}/.gitkeep`, '', report);
    ignoreRuntime(root, 'runs', 'worktrees', 'cache');
  } catch (e) {
    if (old === null) fs.rmSync(file);
    else writeFile(file, old);
    throw e;
  }
  writeFile(file, TEAM_IGNORE);
  report[old === null ? 'created' : 'updated'].push(IGNORE);

  const shared = ['.factory', 'AGENTS.md', 'CLAUDE.md', '.claude/settings.json', ...(isLegacy(root) ? ['docs/factory'] : [])];
  const review = git(root, ['ls-files', '--modified', '--others', '--exclude-standard', '--', ...shared]);
  return { ...report, review: [...new Set(review.split('\n').filter(Boolean))] };
}

export function createLabels(root, prefix = loadConfig(root).intake.labels_prefix) {
  return LABELS.map((l) => {
    const res = sh('gh', ['label', 'create', `${prefix}${l}`, '--force', '--color', '5319e7', '--description', 'software factory'], { cwd: root });
    return { label: `${prefix}${l}`, ok: res.status === 0, error: res.status === 0 ? undefined : res.stderr?.trim() };
  });
}

export function doctor(root) {
  const checks = [];
  const add = (name, ok, detail, required = true) => checks.push({ name, ok, detail, required });
  add('config present', fs.existsSync(configPath(root)), configPath(root));
  let cfg = null;
  try {
    cfg = loadConfig(root);
    add('config valid', true, `tier ${cfg.tier}`);
  } catch (e) {
    add('config valid', false, e.message);
  }
  const found = scan(root);
  add('git repository with a commit', found.is_git && found.has_commit, 'the factory branches from HEAD');
  add('mode', true, modeOf(root));
  const charter = charterRel(root);
  if (has(root, CHARTER) && has(root, LEGACY_CHARTER)) add('charter', false, `two charters: ${CHARTER} and ${LEGACY_CHARTER}; keep one`);
  else {
    const ok = has(root, charter) && !/TODO:/.test(read(root, charter));
    add('charter', ok, `${path.join(root, charter)}${ok ? '' : ', with no TODO left'}`);
  }
  if (cfg) {
    for (const g of cfg.gates.required) add(`gate command: ${g}`, !!cfg.gates.commands?.[g], cfg.gates.commands?.[g] || 'missing: gates will report MISCONFIGURED');
    if (cfg.execution.mode === 'docker') {
      add('docker', found.docker_available, 'required by execution.mode: docker');
      add('sandbox Dockerfile', has(root, '.factory/sandbox/Dockerfile'), '.factory/sandbox/Dockerfile');
    }
  }
  const { table, problems } = priceTable(cfg);
  add('price table', !problems.length, problems.length ? problems.join('; ') : `prices as of ${table.as_of}`, false);
  add('gh authenticated', found.gh_authenticated, 'needed for issues and pull requests', false);
  add('origin remote', !!found.remote, found.remote || 'no remote: PRs cannot be opened', false);
  return { ok: checks.every((c) => c.ok || !c.required), checks };
}
