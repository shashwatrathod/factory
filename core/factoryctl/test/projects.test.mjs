import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { addProject, removeProject, readRegistry, projectId, factoryHome } from '../lib/projects.mjs';
import { FactoryError } from '../lib/util.mjs';
import { tmp } from './cost-fixtures.mjs';

const BIN = fileURLToPath(new URL('../bin/factoryctl.mjs', import.meta.url));
const USAGE = 'usage: projects add [--path <dir>] | list [--json] | remove <id>';
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'ignore' });

function repo(parent, name) {
  const dir = path.join(parent, name);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  return fs.realpathSync(dir);
}

const hex6 = (root) => crypto.createHash('sha256').update(root).digest('hex').slice(0, 6);
const registryOf = (home) => path.join(home, 'projects.json');
const readFile = (file) => fs.readFileSync(file, 'utf8');

function ctl(home, args, cwd = process.cwd()) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: { ...process.env, FACTORY_HOME: home } });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('board B-36 projects add, list, remove, ids and duplicates', (t) => {
  const base = tmp(t, 'proj-');
  const home = path.join(base, 'home');
  const appOne = repo(base, 'App One');
  const api = repo(path.join(base, 'a'), 'api');
  const api2 = repo(path.join(base, 'b'), 'api');
  const link = path.join(base, 'link-to-app');
  fs.symlinkSync(appOne, link);
  const file = registryOf(home);
  assert.equal(fs.existsSync(file), false);

  const idOne = `app-one-${hex6(appOne)}`;
  const idApi = `api-${hex6(api)}`;
  const first = ctl(home, ['projects', 'add', '--path', appOne]);
  assert.deepEqual([first.code, first.out, first.err], [0, `registered ${idOne}  ${appOne}\n`, '']);

  // No --path: a subfolder (and a worktree) of the repository resolves to the repository root.
  fs.mkdirSync(path.join(api, 'sub', 'deep'), { recursive: true });
  const second = ctl(home, ['projects', 'add'], path.join(api, 'sub', 'deep'));
  assert.deepEqual([second.code, second.out], [0, `registered ${idApi}  ${api}\n`]);

  const before = readFile(file);
  for (const target of [appOne, link]) {
    const again = ctl(home, ['projects', 'add', '--path', target]);
    assert.deepEqual([again.code, again.out, again.err], [0, `already registered ${idOne}  ${appOne}\n`, '']);
  }
  assert.equal(readFile(file), before);

  const doc = JSON.parse(before);
  assert.deepEqual(Object.keys(doc), ['version', 'projects']);
  assert.equal(doc.version, 1);
  assert.deepEqual(doc.projects.map((p) => p.id), [idOne, idApi]);
  assert.deepEqual(doc.projects.map((p) => p.name), ['App One', 'api']);
  assert.deepEqual(doc.projects.map((p) => p.root), [appOne, api]);
  for (const p of doc.projects) {
    assert.deepEqual(Object.keys(p), ['id', 'name', 'root', 'added']);
    assert.equal(new Date(p.added).toISOString(), p.added);
  }

  git(api, 'commit', '-q', '--allow-empty', '-m', 'init');
  const wt = path.join(base, 'api-wt');
  git(api, 'worktree', 'add', '-q', wt);
  const viaWorktree = ctl(home, ['projects', 'add', '--path', wt]);
  assert.equal(viaWorktree.out, `already registered ${idApi}  ${api}\n`);

  // Two folders named api get different ids.
  const other = ctl(home, ['projects', 'add', '--path', api2]);
  const idApi2 = `api-${hex6(api2)}`;
  assert.equal(other.out, `registered ${idApi2}  ${api2}\n`);
  assert.notEqual(idApi, idApi2);

  const list = ctl(home, ['projects', 'list']);
  assert.equal(list.out, `${idOne}  App One  ${appOne}\n${idApi}  api  ${api}\n${idApi2}  api  ${api2}\n`);
  fs.rmSync(api2, { recursive: true });
  assert.equal(ctl(home, ['projects', 'list']).out.split('\n')[2], `${idApi2}  api  ${api2}  (missing)`);
  const json = JSON.parse(ctl(home, ['projects', 'list', '--json']).out);
  assert.deepEqual(json.map((p) => [p.id, p.available]), [[idOne, true], [idApi, true], [idApi2, false]]);
  assert.deepEqual(Object.keys(json[0]), ['id', 'name', 'root', 'added', 'available']);

  const removed = ctl(home, ['projects', 'remove', idApi]);
  assert.deepEqual([removed.code, removed.out], [0, `removed ${idApi}\n`]);
  assert.deepEqual(JSON.parse(readFile(file)).projects.map((p) => p.id), [idOne, idApi2]);
  assert.ok(fs.existsSync(api), 'remove leaves the folder untouched');

  // A missing registry is an empty list and is created by the first add.
  const empty = path.join(base, 'empty-home');
  assert.equal(ctl(empty, ['projects', 'list']).out, 'no projects registered\n');
  assert.equal(ctl(empty, ['projects', 'list', '--json']).out.trim(), '[]');
  assert.equal(fs.existsSync(registryOf(empty)), false);
  ctl(empty, ['projects', 'add', '--path', appOne]);
  assert.equal(fs.existsSync(registryOf(empty)), true);
});

test('board B-36 ids: slug rules, hash of the realpath, FACTORY_HOME', (t) => {
  const base = tmp(t, 'proj-');
  const name = (n) => {
    const dir = path.join(base, n);
    fs.mkdirSync(dir, { recursive: true });
    return projectId(dir);
  };
  assert.equal(name('App One'), `app-one-${hex6(path.join(base, 'App One'))}`);
  assert.match(name('!!!'), /^project-[0-9a-f]{6}$/);
  assert.match(name('--My__Repo.v2--'), /^my-repo-v2-[0-9a-f]{6}$/);
  const long = name(`${'abcdefghij-'.repeat(8)}end`);
  assert.match(long, /^[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{6}$/);
  assert.ok(long.length <= 47, long);
  assert.equal(name('日本語'), `project-${hex6(path.join(base, '日本語'))}`);
  const saved = process.env.FACTORY_HOME;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  process.env.FACTORY_HOME = path.join(base, 'elsewhere');
  assert.equal(factoryHome(), path.join(base, 'elsewhere'));
  delete process.env.FACTORY_HOME;
  assert.equal(factoryHome(), path.join(os.homedir(), '.factory'));
});

test('board B-36 init-write registers the repository and only warns when it cannot', (t) => {
  const base = tmp(t, 'proj-');
  const home = path.join(base, 'home');
  const app = repo(base, 'fresh');
  const run = ctl(home, ['init-write', '--answers', '{"purpose":"x"}'], app);
  assert.equal(run.code, 0, run.err);
  assert.ok(JSON.parse(run.out).created.includes('.factory/factory.yaml'));
  assert.deepEqual(JSON.parse(readFile(registryOf(home))).projects.map((p) => p.root), [app]);
  ctl(home, ['init-write', '--answers', '{"purpose":"x"}'], app);
  assert.equal(JSON.parse(readFile(registryOf(home))).projects.length, 1);

  const bad = path.join(base, 'bad-home');
  fs.mkdirSync(bad);
  fs.writeFileSync(registryOf(bad), '{ nope');
  const other = repo(base, 'other');
  const warned = ctl(bad, ['init-write', '--answers', '{"purpose":"x"}'], other);
  assert.equal(warned.code, 0);
  assert.ok(JSON.parse(warned.out).created.includes('.factory/factory.yaml'));
  assert.ok(warned.err.startsWith(`warning: could not register this repository in ${registryOf(bad)}: `), warned.err);
  assert.equal(readFile(registryOf(bad)), '{ nope');
});

test('board B-37 bad commands and bad registry file change nothing', (t) => {
  const base = tmp(t, 'proj-');
  const home = path.join(base, 'home');
  const app = repo(base, 'app');
  const aFile = path.join(base, 'plain.txt');
  fs.writeFileSync(aFile, 'x');
  const file = registryOf(home);
  const missing = path.join(base, 'no-such-dir');

  const refused = (args, err, cwd) => {
    const r = ctl(home, args, cwd);
    assert.equal(r.code, 1, args.join(' '));
    assert.equal(r.out, '', args.join(' '));
    assert.equal(r.err, `${err}\n`, args.join(' '));
  };
  refused(['projects', 'add', '--path', missing], `not a directory: ${missing}`);
  refused(['projects', 'add', '--path', aFile], `not a directory: ${aFile}`);
  refused(['projects', 'remove', 'nope-123456'], 'no project "nope-123456"');
  refused(['projects'], USAGE);
  refused(['projects', 'frobnicate'], USAGE);
  refused(['projects', 'remove'], USAGE);
  assert.equal(fs.existsSync(file), false, 'registry still absent');

  assert.equal(ctl(home, ['projects', 'add', '--path', app]).code, 0);
  const good = readFile(file);
  refused(['projects', 'remove', 'nope-123456'], 'no project "nope-123456"');
  assert.equal(readFile(file), good);

  const reasons = [
    ['{ not json', /^.+/],
    [JSON.stringify({ version: 2, projects: [] }), 'unsupported version 2'],
    [JSON.stringify({ version: 1, projects: {} }), 'projects must be an array'],
  ];
  for (const [content, reason] of reasons) {
    fs.writeFileSync(file, content);
    for (const args of [['projects', 'list'], ['projects', 'add', '--path', app], ['projects', 'remove', 'x-123456'], ['projects', 'list', '--json']]) {
      const r = ctl(home, args);
      assert.equal(r.code, 1, `${content} ${args.join(' ')}`);
      assert.equal(r.out, '');
      const prefix = `cannot read ${file}: `;
      assert.ok(r.err.startsWith(prefix), r.err);
      const got = r.err.slice(prefix.length).trimEnd();
      if (typeof reason === 'string') assert.equal(got, reason);
      else assert.match(got, reason);
      assert.equal(readFile(file), content);
    }
  }
});

test('board B-37 dashboard --all refuses a bad registry and serves a good one without writing dashboard.json', async (t) => {
  const base = tmp(t, 'proj-');
  const home = path.join(base, 'home');
  const app = repo(base, 'served');
  const cwd = path.join(base, 'not-a-repo');
  fs.mkdirSync(cwd);
  fs.mkdirSync(home);
  fs.writeFileSync(registryOf(home), '{ "version": 3, "projects": [] }');
  const refused = ctl(home, ['dashboard', '--all', '--port', '0'], cwd);
  assert.deepEqual([refused.code, refused.out, refused.err], [1, '', `cannot read ${registryOf(home)}: unsupported version 3\n`]);

  fs.rmSync(registryOf(home));
  ctl(home, ['projects', 'add', '--path', app]);
  const child = spawn(process.execPath, [BIN, 'dashboard', '--all', '--port', '0'], { cwd, env: { ...process.env, FACTORY_HOME: home } });
  t.after(() => child.kill());
  const url = await new Promise((resolve, reject) => {
    let out = '';
    child.stdout.on('data', (c) => {
      out += c;
      const m = /factory dashboard: (http:\/\/\S+)/.exec(out);
      if (m) resolve(m[1]);
    });
    child.on('exit', () => reject(new Error(`exited early: ${out}`)));
  });
  const addr = new URL(url);
  const res = await fetch(`${addr.origin}/api/projects`, { headers: { 'x-factory-token': addr.searchParams.get('t') } });
  const body = await res.json();
  assert.equal(body.mode, 'central');
  assert.deepEqual(body.projects.map((p) => p.id), [projectId(app)]);
  assert.equal((await fetch(`${addr.origin}/api/projects`)).status, 401);
  assert.equal(fs.existsSync(path.join(cwd, '.factory')), false, 'no dashboard.json and no repository config');
});

test('board B-38 registry write is temp plus rename', (t) => {
  const base = tmp(t, 'proj-');
  const home = path.join(base, 'home');
  const a = repo(base, 'alpha');
  const b = repo(base, 'beta');
  const saved = process.env.FACTORY_HOME;
  t.after(() => { mock.restoreAll(); if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  process.env.FACTORY_HOME = home;
  const file = registryOf(home);
  const names = () => fs.readdirSync(home).sort();

  // Normal write: temp file first, one rename, nothing left behind, trailing newline.
  const writes = [];
  const renames = [];
  const realWrite = fs.writeFileSync;
  const realRename = fs.renameSync;
  mock.method(fs, 'writeFileSync', (p, ...rest) => { writes.push(String(p)); return realWrite(p, ...rest); });
  mock.method(fs, 'renameSync', (from, to) => { renames.push([String(from), String(to)]); return realRename(from, to); });
  assert.equal(addProject(a).added, true);
  mock.restoreAll();
  assert.ok(writes.length >= 1 && writes.every((p) => p !== file && path.dirname(p) === home && p.endsWith('.tmp')), writes.join());
  assert.equal(renames.length, 1);
  assert.deepEqual(renames[0][1], file);
  assert.equal(path.dirname(renames[0][0]), home);
  assert.deepEqual(names(), ['projects.json']);
  assert.ok(readFile(file).endsWith('}\n'));

  // A stray temp file from another process is ignored and left alone.
  const stray = path.join(home, 'projects.json.99999.tmp');
  fs.writeFileSync(stray, 'junk');
  assert.equal(readRegistry().length, 1);
  assert.equal(addProject(b).added, true);
  assert.deepEqual(names(), ['projects.json', 'projects.json.99999.tmp']);
  assert.equal(readFile(stray), 'junk');
  fs.rmSync(stray);

  // A failed rename: FactoryError "cannot write <file>: <reason>", old file byte-identical, no temp left.
  const old = readFile(file);
  mock.method(fs, 'renameSync', () => { throw new Error('boom'); });
  const c = repo(base, 'gamma');
  for (const op of [() => addProject(c), () => removeProject(readRegistry()[0].id)]) {
    assert.throws(op, (e) => e instanceof FactoryError && e.message === `cannot write ${file}: boom`);
    assert.equal(readFile(file), old);
    assert.deepEqual(names(), ['projects.json']);
  }
  mock.restoreAll();
  assert.equal(removeProject(readRegistry()[0].id).id.startsWith('alpha-'), true);
  assert.deepEqual(names(), ['projects.json']);
});
