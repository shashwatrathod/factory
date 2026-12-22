import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { projectId } from '../lib/projects.mjs';
import { runPath, tmp } from './cost-fixtures.mjs';
import { TOKEN, api, boot, pageBase, put, raw, repo, run, runDetail, worktree } from './documents-fixtures.mjs';

const SANDBOX = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads allow-modals; frame-ancestors 'self'";
const PAGE_HEADERS = {
  'content-security-policy': SANDBOX,
  'access-control-allow-origin': '*',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
};
const PLUMBING = ['content-type', 'content-length', 'date', 'connection', 'keep-alive', 'transfer-encoding'];
const sealed = (res, what) => assert.deepEqual(Object.fromEntries(Object.entries(res.headers).filter(([k]) => !PLUMBING.includes(k))), PAGE_HEADERS, what);
const NOT_FOUND = '{"error":"not found"}';

/** A run with one page, and the URL prefix its key opens. */
async function served(t, { yaml = 'documents: { assets: [docs/assets] }\n', files = {}, opts, id = 'run-a' } = {}) {
  const { root, id: project } = repo(t, yaml);
  run(root, id, { 'arch/ARCHITECTURE.html': '<h1>arch</h1>' });
  put(root, files);
  const port = await boot(t, root, opts);
  const url = (await runDetail(port, id)).pages['arch/ARCHITECTURE.html'];
  const base = pageBase(url);
  return { root, project, port, url, base, get: (rel, o) => raw(port, base + rel, o) };
}

async function refused(get, rels) {
  for (const rel of rels) {
    const res = await get(rel);
    assert.equal(res.status, 404, rel);
    assert.equal(res.text, NOT_FOUND, rel);
  }
}

test('B-03 page and relative asset are served', async (t) => {
  const s = await served(t, { files: { 'docs/assets/site.css': 'body{}', 'docs/assets/ä b.js': '1' } });
  assert.ok(!s.url.includes(TOKEN));
  const page = await raw(s.port, s.url);
  assert.deepEqual([page.status, page.text, page.headers['content-type']], [200, '<h1>arch</h1>', 'text/html; charset=utf-8']);
  sealed(page, 'page');
  const css = new URL('../../../../docs/assets/site.css', `http://x${s.url}`).pathname;
  const res = await raw(s.port, css);
  assert.deepEqual([res.status, res.text, res.headers['content-type']], [200, 'body{}', 'text/css; charset=utf-8']);
  sealed(res, 'css');
  assert.equal((await s.get(`docs/assets/${encodeURIComponent('ä b.js')}`)).status, 200);
});

test('B-04 content types', async (t) => {
  const types = {
    html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
    json: 'application/json; charset=utf-8', svg: 'image/svg+xml; charset=utf-8', png: 'image/png', gif: 'image/gif', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  };
  const files = Object.fromEntries([...Object.keys(types).map((e) => [`docs/assets/f.${e}`, e]), ['docs/assets/u.PNG', 'x']]);
  for (const name of ['a.md', 'a.yaml', 'a.log', 'a.jsonl', 'plain']) files[`docs/assets/${name}`] = 'x';
  const s = await served(t, { files });
  for (const [ext, type] of Object.entries(types)) {
    const res = await s.get(`docs/assets/f.${ext}`);
    assert.deepEqual([res.status, res.headers['content-type'], res.text], [200, type, ext], ext);
  }
  assert.equal((await s.get('docs/assets/u.PNG')).headers['content-type'], 'image/png');
  await refused(s.get, ['a.md', 'a.yaml', 'a.log', 'a.jsonl', 'plain'].map((n) => `docs/assets/${n}`));
});

test('B-05 only listed folders are readable', async (t) => {
  const s = await served(t, { files: { 'docs/assets/ok.css': 'x', 'docs/other.css': 'x', 'src/app.js': 'x', 'package.json': '{}', '.git/config.json': '{}', '.factory/dashboard.json': '{}' } });
  run(s.root, 'run-b', { 'arch/ARCHITECTURE.html': 'other' });
  put(worktree(s.root, 'run-b'), { 'docs/assets/ok.css': 'x' });
  put(runPath(s.root, 'run-a'), { 'cost/summary.json': '{}', 'logs/a.json': '{}', 'gates/a.json': '{}' });
  assert.equal((await s.get('docs/assets/ok.css')).status, 200);
  const mine = '.factory/runs/run-a/';
  await refused(s.get, [
    `${mine}run.json`, `${mine}events.jsonl`, `${mine}cost/summary.json`, `${mine}logs/a.json`, `${mine}gates/a.json`,
    '.factory/dashboard.json', '.factory/factory.yaml', '.factory/runs/run-b/arch/ARCHITECTURE.html', '.factory/worktrees/run-b/docs/assets/ok.css',
    '.git/config.json', 'docs/other.css', 'src/app.js', 'package.json', '', 'docs/assets',
  ]);
});

test('B-06 traversal hidden files and links are refused', async (t) => {
  const outside = tmp(t, 'outside-');
  put(outside, { 'x.css': 'x' });
  const s = await served(t, {
    yaml: 'documents: { assets: [docs/assets, toroot, tofactory, togit, tooutside] }\n',
    files: { 'docs/assets/ok.css': 'x', 'docs/assets/.hidden.css': 'x', 'docs/assets/.h/a.css': 'x', 'docs/secret.css': 'x', '.factory/dashboard.json': '{}', '.git/c.json': '{}', 'top.css': 'x' },
  });
  const assets = path.join(s.root, 'docs/assets');
  fs.symlinkSync(path.join(s.root, 'docs/secret.css'), path.join(assets, 'out.css'));
  fs.symlinkSync(path.join(assets, '.hidden.css'), path.join(assets, 'shy.css'));
  fs.symlinkSync(path.join(s.root, '.factory/dashboard.json'), path.join(assets, 'token.json'));
  fs.symlinkSync(path.join(assets, 'ok.css'), path.join(assets, 'in.css'));
  fs.symlinkSync(s.root, path.join(s.root, 'toroot'));
  fs.symlinkSync(path.join(s.root, '.factory'), path.join(s.root, 'tofactory'));
  fs.symlinkSync(path.join(s.root, '.git'), path.join(s.root, 'togit'));
  fs.symlinkSync(outside, path.join(s.root, 'tooutside'));
  assert.equal((await s.get('docs/assets/in.css')).status, 200);
  await refused(s.get, [
    'docs/assets/../secret.css', 'docs/assets/%2e%2e/secret.css', 'docs/assets/%2E%2E%2Fsecret.css', 'docs/assets%2F..%2Fsecret.css', 'docs/assets/./ok.css', 'docs/assets//ok.css',
    'docs/assets/.hidden.css', 'docs/assets/.h/a.css', 'docs/assets/out.css', 'docs/assets/shy.css', 'docs/assets/token.json', 'docs/assets/%00.css', 'docs/assets/%zz.css',
    'toroot/top.css', 'tofactory/dashboard.json', 'togit/c.json', 'tooutside/x.css',
  ]);
});

test('B-07 the key opens only its run', async (t) => {
  const s = await served(t);
  run(s.root, 'run-b', { 'arch/ARCHITECTURE.html': 'b' });
  const key = s.base.split('/')[4];
  assert.ok(key.length >= 32 && !key.includes(TOKEN));
  const file = '.factory/runs/run-b/arch/ARCHITECTURE.html';
  assert.equal((await raw(s.port, `/page/${s.project}/run-b/${key}/${file}`)).status, 404);
  const mine = '.factory/runs/run-a/arch/ARCHITECTURE.html';
  for (const p of [`/page/other-abcdef/run-a/${key}/${mine}`, `/page/${s.project}/run-a/wrong/${mine}`, `/page/${s.project}/../${key}/${mine}`]) {
    assert.equal((await raw(s.port, p)).status, 404, p);
  }
  const restarted = await boot(t, s.root, undefined, 'another-token');
  assert.equal((await raw(restarted, s.url)).status, 404);
  assert.equal((await raw(s.port, `/api/runs/run-a?t=${key}`)).status, 401);
  assert.equal((await raw(s.port, '/api/runs/run-a', { headers: { 'x-factory-token': key } })).status, 401);
});

test('B-08 every outcome is sealed', async (t) => {
  const s = await served(t, {
    files: { 'docs/assets/locked.css': 'x' },
    opts: { readFile: (f) => { if (f.endsWith('locked.css')) throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return fs.readFileSync(f); } },
  });
  const cases = [[200, s.url, {}], [404, `${s.base}nope.css`, {}], [500, `${s.base}docs/assets/locked.css`, {}], [404, '/page/', {}], [403, s.url, { headers: { host: 'evil.example' } }],
    ...['POST', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'].map((method) => [404, s.url, { method }])];
  for (const [status, p, o] of cases) {
    const res = await raw(s.port, p, o);
    assert.equal(res.status, status, `${o.method || 'GET'} ${p}`);
    sealed(res, `${status} ${p}`);
  }
  assert.equal((await raw(s.port, `${s.base}docs/assets/locked.css`)).text, '{"error":"cannot read the file"}');
  for (const p of ['/', '/board.js', '/api/runs']) {
    const res = await api(s.port, p);
    assert.equal(res.headers['content-security-policy'], "default-src 'self'; frame-ancestors 'none'", p);
    assert.equal(res.headers['access-control-allow-origin'], undefined, p);
  }
});

test('B-09 worktree copies', async (t) => {
  const { root } = repo(t, 'documents: { locations: [docs/arch] }\n');
  run(root, 'run-a');
  run(root, 'run-c');
  put(root, { 'docs/arch/a.html': 'checkout', 'docs/arch/a.md': 'checkout md' });
  const tree = worktree(root, 'run-a');
  put(tree, { 'docs/arch/a.html': 'worktree', 'docs/arch/a.md': 'worktree md', 'src/x.css': 'x' });
  const port = await boot(t, root);
  const a = await runDetail(port, 'run-a');
  assert.deepEqual(a.repository.files, ['docs/arch/a.md']);
  const url = a.repository.pages['docs/arch/a.html'];
  assert.ok(url.includes('/.factory/worktrees/run-a/docs/arch/a.html?v='), url);
  assert.equal((await raw(port, url)).text, 'worktree');
  assert.equal((await api(port, '/api/runs/run-a/artifact?doc=docs%2Farch%2Fa.md')).text, 'worktree md');
  assert.equal((await raw(port, `${pageBase(url)}.factory/worktrees/run-a/src/x.css`)).status, 404);
  const c = await runDetail(port, 'run-c');
  assert.equal((await raw(port, c.repository.pages['docs/arch/a.html'])).text, 'checkout');
});

test('B-10 central mode', async (t) => {
  const one = repo(t, 'documents: { assets: [one] }\n');
  const two = repo(t, 'documents: { assets: [two] }\n');
  for (const { root } of [one, two]) {
    run(root, 'run-a', { 'arch/ARCHITECTURE.html': root });
    put(root, { 'one/a.css': `one ${root}`, 'two/a.css': `two ${root}` });
  }
  const home = tmp(t, 'home-');
  put(home, { 'projects.json': JSON.stringify({ version: 1, projects: [one, two].map((p) => ({ id: projectId(p.root), name: 'x', root: p.root })) }) });
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = home;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const port = await boot(t, null, { central: true });
  const urlOf = async (p) => (await runDetail(port, 'run-a', p.id)).pages['arch/ARCHITECTURE.html'];
  const [a, b] = [await urlOf(one), await urlOf(two)];
  assert.equal((await raw(port, a)).text, one.root);
  assert.equal((await raw(port, b)).text, two.root);
  assert.equal((await raw(port, `${pageBase(a)}one/a.css`)).text, `one ${one.root}`);
  assert.equal((await raw(port, `${pageBase(a)}two/a.css`)).status, 404);
  assert.equal((await raw(port, `${pageBase(b)}two/a.css`)).text, `two ${two.root}`);
  fs.rmSync(two.root, { recursive: true, force: true });
  const gone = await raw(port, b);
  assert.deepEqual([gone.status, gone.text], [404, NOT_FOUND]);
});

test('B-14 refused files are logged', async (t) => {
  const s = await served(t);
  const log = t.mock.method(console, 'error', () => {});
  const key = s.base.split('/')[4];
  assert.equal((await s.get(`docs/ev%0Ail%0D%1B-${key}.css`)).status, 404);
  assert.deepEqual(log.mock.calls.map((c) => c.arguments.join(' ')), ['page refused: docs/evil-.css']);
  log.mock.resetCalls();
  assert.equal((await raw(s.port, s.url.replace(key, 'x'.repeat(key.length)))).status, 404);
  assert.equal((await raw(s.port, s.url)).status, 200);
  assert.equal(log.mock.callCount(), 0);
});

test('B-29 settings are read live', async (t) => {
  const s = await served(t, { files: { 'docs/assets/a.css': 'x' } });
  const config = path.join(s.root, '.factory', 'factory.yaml');
  const before = fs.readFileSync(config, 'utf8');
  assert.equal((await s.get('docs/assets/a.css')).status, 200);
  fs.writeFileSync(config, 'execution: { mode: host }\n');
  assert.equal((await s.get('docs/assets/a.css')).status, 404);
  fs.writeFileSync(config, before);
  assert.equal((await s.get('docs/assets/a.css')).status, 200);
});
