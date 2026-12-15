import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../lib/dashboard.mjs';
import { setup, tmp } from './cost-fixtures.mjs';

const DASH = fileURLToPath(new URL('../dashboard/', import.meta.url));
const DIST = fileURLToPath(new URL('../../../dist/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const CLASSIC = ['index.html', 'app.js', 'markdown.js', 'styles.css'];

async function boot(t, root, token, opts) {
  const { server } = createServer(root, token, opts);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

/** Requests every dashboard file by name, without a token, and returns the names that were not served. */
async function walk(base, files) {
  const missing = [];
  for (const name of files) {
    const res = await fetch(`${base}/${name}`);
    if (res.status === 404) { missing.push(name); continue; }
    assert.equal(res.status, 200, name);
    assert.equal(res.headers.get('content-type'), `${TYPES[path.extname(name)]}; charset=utf-8`, name);
    assert.equal(Buffer.compare(Buffer.from(await res.arrayBuffer()), fs.readFileSync(path.join(DASH, name))), 0, name);
  }
  return missing;
}

test('board B-04 every dashboard file is served and copied to dist', async (t) => {
  const files = fs.readdirSync(DASH).filter((f) => TYPES[path.extname(f)]).sort();
  for (const name of [...CLASSIC, 'summary.js']) assert.ok(files.includes(name), `${name} exists`);

  const { root } = setup(t);
  const single = await boot(t, root, 'tok');
  assert.deepEqual(await walk(single, files), []);

  for (const target of ['claude', 'antigravity']) {
    for (const name of files) {
      assert.equal(Buffer.compare(fs.readFileSync(path.join(DIST, target, 'dashboard', name)), fs.readFileSync(path.join(DASH, name))), 0, `dist/${target}/dashboard/${name}`);
    }
  }

  for (const bad of ['board-model.mjs', 'x/board.js', '..%2Fapp.js', '%2e%2e%2fapp.js', 'nope.js']) {
    const res = await fetch(`${single}/${bad}`);
    assert.equal(res.status, 404, bad);
    assert.deepEqual(await res.json(), { error: 'not found' }, bad);
  }

  // Central mode: the four classic files are the only 404s.
  const home = tmp(t, 'home-');
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = home;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const central = await boot(t, null, 'tok', { central: true });
  assert.deepEqual((await walk(central, files)).sort(), [...CLASSIC].sort());
  for (const name of CLASSIC) assert.deepEqual(await (await fetch(`${central}/${name}`)).json(), { error: 'not found' }, name);
});
