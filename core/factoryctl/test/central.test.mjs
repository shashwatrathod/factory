import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../lib/dashboard.mjs';
import { addProject, registryResolver, registryFile, projectId } from '../lib/projects.mjs';
import { requestGate, readGate } from '../lib/run.mjs';
import { ledgerPath } from '../lib/ledger.mjs';
import { setup, tmp, addRun, runPath } from './cost-fixtures.mjs';

const TOKEN = 'test-token';

/** Points the registry at a fresh temp directory for the rest of the test. */
function useHome(t) {
  const dir = tmp(t, 'home-');
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = dir;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  return dir;
}

/** A fixture project, registered when `register` is true. Returns `{ root, id }`. */
function proj(t, { yaml = '', register = true } = {}) {
  const { root } = setup(t, yaml);
  return { root, id: register ? addProject(root).project.id : projectId(root) };
}

async function boot(t, root, opts) {
  const { server } = createServer(root, TOKEN, opts);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}

/** A raw request: the path is sent as written (fetch would normalise `..` and `%2e%2e`). */
function raw(port, method, p, { token = TOKEN, body } = {}) {
  return new Promise((resolve, reject) => {
    const headers = token ? { 'x-factory-token': token } : {};
    const req = http.request({ hostname: '127.0.0.1', port, method, path: p, headers }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let parsed = text;
        try { parsed = JSON.parse(text); } catch { /* plain text */ }
        resolve({ status: res.statusCode, body: parsed, type: res.headers['content-type'] });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

/** The first chunk an event stream sends. */
function firstChunk(port, p) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: p, headers: { 'x-factory-token': TOKEN } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); res.on('end', () => resolve({ status: res.statusCode })); return; }
      res.once('data', (c) => { resolve({ status: 200, text: String(c) }); req.destroy(); });
    });
    req.on('error', (e) => (e.code === 'ECONNRESET' ? null : reject(e)));
    req.end();
  });
}

const withGates = (root, id) => { for (const d of ['gates', 'logs']) fs.mkdirSync(runPath(root, id, d), { recursive: true }); };

function walkFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walkFiles(full) : [`${full}\n${fs.readFileSync(full, 'utf8')}`];
  }).sort();
}

const eventually = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 25));
  }
};

test('board B-39 resolver and 404 for unknown, malformed and traversal ids', async (t) => {
  const home = useHome(t);
  const a = proj(t);
  const b = proj(t);
  fs.rmSync(b.root, { recursive: true });
  const doc = JSON.parse(fs.readFileSync(registryFile(), 'utf8'));
  doc.projects.push(
    { id: '../x', name: 'x', root: '/tmp/x', added: new Date().toISOString() },
    { id: 'rel-123456', name: 'rel', root: 'relative/dir', added: new Date().toISOString() },
  );
  fs.writeFileSync(registryFile(), JSON.stringify(doc));
  assert.equal(registryFile(), path.join(home, 'projects.json'));

  const { resolve, list } = registryResolver();
  assert.equal(resolve(a.id), a.root);
  assert.equal(resolve(b.id), b.root, 'existence is checked by the route, not the resolver');
  for (const bad of [a.id.toUpperCase(), 'nothing-abcdef', '', undefined, null, 5, '..', '../x', '%2e%2e', 'a/b', 'a\\b', `${a.id}\0`, `${'a'.repeat(200)}-abcdef`, 'rel-123456', `${'a'.repeat(54)}-abcdef`]) {
    assert.equal(resolve(bad), null, JSON.stringify(bad));
  }
  assert.deepEqual(list().map((p) => p.id), [a.id, b.id], 'invalid hand-edited entries are not listed');
  const c = proj(t);
  assert.equal(resolve(c.id), c.root, 'a project added after the resolver was made resolves');

  // Over HTTP.
  addRun(a.root, { id: 'run-a' });
  withGates(a.root, 'run-a');
  requestGate(a.root, { id: 'run-a' }, 'spec');
  const port = await boot(t, null, { central: true });
  const get = (p, o) => raw(port, 'GET', p, o);
  const ok = await get(`/api/p/${a.id}/runs`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.runs[0].id, 'run-a');
  assert.deepEqual((await get(`/api/p/${b.id}/runs`)).body, { error: 'project unavailable' });
  assert.equal((await get(`/api/p/${b.id}/runs`)).status, 404);

  const bad = [a.id.toUpperCase(), 'nothing-abcdef', '..', '%2e%2e', '%2e%2e%2f', '..%2f..%2fetc', '%252e%252e', `${a.id}%00`, '%E0%A4%A', 'a%2Fb', 'a%5Cb',
    'a'.repeat(200), `${'a'.repeat(54)}-abcdef`, '..%2fx', 'rel-123456'];
  for (const id of bad) {
    const r = await get(`/api/p/${id}/runs`);
    assert.deepEqual([r.status, r.body], [404, { error: 'not found' }], id);
    const post = await raw(port, 'POST', `/api/p/${id}/gates/run-a/spec`, { body: '{"decision":"approve"}' });
    assert.deepEqual([post.status, post.body], [404, { error: 'not found' }], `POST ${id}`);
  }
  assert.equal(readGate(a.root, 'run-a', 'spec').status, 'pending', 'no gate file was written');
  assert.deepEqual((await raw(port, 'POST', `/api/p/${b.id}/gates/run-a/spec`, { body: '{"decision":"approve"}' })).body, { error: 'project unavailable' });
  assert.equal((await get('/api/p/')).status, 404);
  assert.equal((await get(`/api/p/${a.id}`)).status, 404);

  // A malformed percent sequence is a 404 and the server stays up, in both modes.
  const { root } = setup(t);
  const singlePort = await boot(t, root);
  for (const p of ['/%E0%A4%A', '/api/%E0%A4%A', '/api/runs/%E0%A4%A', '/api/p/%E0%A4%A/runs', `/api/p/${a.id}/runs/%E0%A4%A`]) {
    for (const [name, pt] of [['central', port], ['single', singlePort]]) {
      const r = await raw(pt, 'GET', p);
      assert.deepEqual([r.status, r.body], [404, { error: 'not found' }], `${name} ${p}`);
    }
  }
  assert.equal((await get(`/api/p/${a.id}/runs`)).status, 200);
  assert.equal((await raw(singlePort, 'GET', '/api/runs')).status, 200);

  // The token is checked first.
  for (const id of [a.id, 'nothing-abcdef', '..%2f', b.id]) assert.deepEqual((await get(`/api/p/${id}/runs`, { token: null })).body, { error: 'missing or wrong token' }, id);
  assert.equal((await get(`/api/p/${a.id}/runs`, { token: 'wrong-token' })).status, 401);

  // A corrupt registry is a 500 on project routes, and static files are still served.
  const keep = fs.readFileSync(registryFile(), 'utf8');
  fs.writeFileSync(registryFile(), '{ nope');
  const broken = await get(`/api/p/${a.id}/runs`);
  assert.equal(broken.status, 500);
  assert.ok(broken.body.error.startsWith(`cannot read ${registryFile()}: `), broken.body.error);
  assert.equal((await get('/api/projects')).status, 500);
  assert.equal((await get('/summary.js', { token: null })).status, 200);
  fs.writeFileSync(registryFile(), keep);
  assert.equal((await get(`/api/p/${a.id}/runs`)).status, 200);
});

const NOW = new Date(2026, 11, 15, 12, 0, 0);
const TODAY = new Date(2026, 11, 15, 9, 0, 0).toISOString();
const YESTERDAY = new Date(2026, 11, 14, 22, 0, 0).toISOString();
const ZERO = { input: 1, output: 1, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0 };
const row = (run, usd, created) => ({ run, task: 't', status: 'done', created, settled: created, as_of: '2026-11-03', coverage: 'full', messages: 1, usd, unpriced: [], tokens: ZERO, models: [], by_stage: {}, by_agent: {}, summary_generated: 'g' });
const writeLedger = (root, rows) => fs.writeFileSync(ledgerPath(root), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));

test('board B-40 /api/projects summaries and unavailable project', async (t) => {
  useHome(t);
  const p1 = proj(t);
  addRun(p1.root, { id: 'r1', status: 'running', created: YESTERDAY });
  addRun(p1.root, { id: 'r2', status: 'running', created: TODAY });
  addRun(p1.root, { id: 'r3', status: 'awaiting_human', created: TODAY });
  writeLedger(p1.root, [row('l1', 0.1, TODAY), row('l2', 0.2, TODAY), row('l3', null, TODAY), row('l4', 5, YESTERDAY)]);
  const p2 = proj(t);
  addRun(p2.root, { id: 's1', status: 'pr_open', created: YESTERDAY });
  addRun(p2.root, { id: 's2', status: 'blocked', created: YESTERDAY });
  addRun(p2.root, { id: 's3', status: 'failed', created: YESTERDAY });
  writeLedger(p2.root, [row('l9', 0.25, TODAY), row('l8', 9, YESTERDAY)]);
  const p3 = proj(t);
  fs.rmSync(p3.root, { recursive: true });
  const p4 = proj(t);
  addRun(p4.root, { id: 'good', status: 'running' });
  fs.mkdirSync(runPath(p4.root, 'bad'), { recursive: true });
  fs.writeFileSync(runPath(p4.root, 'bad', 'run.json'), '{ nope');

  const port = await boot(t, null, { central: true, now: () => NOW });
  const before = [p1, p2, p4].map((p) => walkFiles(p.root));
  const res = await raw(port, 'GET', '/api/projects');
  assert.equal(res.status, 200);
  assert.equal(res.body.mode, 'central');
  assert.equal(res.body.server_now, NOW.toISOString());
  assert.deepEqual(res.body.projects.map((p) => p.id), [p1.id, p2.id, p3.id, p4.id]);
  const [s1, s2, s3, s4] = res.body.projects;
  const keys = ['available', 'cost_today_usd', 'error', 'id', 'name', 'needs_you', 'running', 'unreadable'];
  for (const s of res.body.projects) assert.deepEqual(Object.keys(s).sort(), keys);
  assert.deepEqual(s1, { id: p1.id, name: path.basename(p1.root), available: true, running: 2, needs_you: 1, cost_today_usd: 0.3, unreadable: 0, error: null });
  assert.deepEqual(s2, { id: p2.id, name: path.basename(p2.root), available: true, running: 0, needs_you: 3, cost_today_usd: 0.25, unreadable: 0, error: null });
  assert.deepEqual(s3, { id: p3.id, name: path.basename(p3.root), available: false, running: 0, needs_you: 0, cost_today_usd: null, unreadable: 0, error: null });
  assert.equal(s4.running, 1);
  assert.equal(s4.unreadable, 1);
  assert.equal(s4.cost_today_usd, null);
  assert.equal(typeof s4.error, 'string');
  const text = JSON.stringify(res.body);
  for (const p of [p1, p2, p3, p4]) assert.ok(!text.includes(p.root), 'no path is returned');
  assert.ok(!('root' in s1));
  assert.deepEqual([p1, p2, p4].map((p) => walkFiles(p.root)), before, 'the call writes nothing');

  assert.deepEqual((await raw(port, 'GET', '/api/projects', { token: null })).body, { error: 'missing or wrong token' });
  assert.equal((await raw(port, 'GET', '/api/projects', { token: null })).status, 401);

  const solo = proj(t, { register: false });
  const singlePort = await boot(t, solo.root, { now: () => NOW });
  const single = await raw(singlePort, 'GET', '/api/projects');
  assert.equal(single.status, 200);
  assert.equal(single.body.mode, 'single');
  assert.equal(single.body.projects.length, 1);
  assert.deepEqual(single.body.projects[0], { id: projectId(solo.root), name: path.basename(solo.root), available: true, running: 0, needs_you: 0, cost_today_usd: 0, unreadable: 0, error: null });
  assert.equal((await raw(singlePort, 'GET', '/api/projects', { token: null })).status, 401);
});

test('board B-41 project routes under /api/p and single-project aliases', async (t) => {
  useHome(t);
  const a = proj(t);
  const b = proj(t);
  for (const [p, id] of [[a, 'run-a'], [b, 'run-b']]) {
    addRun(p.root, { id, task: `task of ${id}` });
    addRun(p.root, { id: 'shared', task: `shared in ${path.basename(p.root)}` });
    for (const r of [id, 'shared']) withGates(p.root, r);
    fs.mkdirSync(runPath(p.root, id, 'spec'), { recursive: true });
    fs.writeFileSync(runPath(p.root, id, 'spec', 'SPEC.md'), `# spec of ${id}\n`);
    requestGate(p.root, { id: 'shared' }, 'spec');
  }
  const central = await boot(t, null, { central: true });
  const onA = await boot(t, a.root);
  const onB = await boot(t, b.root);

  const routes = (run) => ['runs', `runs/${run}`, `runs/${run}/artifact?path=spec/SPEC.md`, 'sandbox'];
  for (const [p, run, solo] of [[a, 'run-a', onA], [b, 'run-b', onB]]) {
    for (const route of routes(run)) {
      const via = await raw(central, 'GET', `/api/p/${p.id}/${route}`);
      const old = await raw(solo, 'GET', `/api/${route}`);
      assert.equal(via.status, 200, route);
      assert.deepEqual([via.status, via.body], [old.status, old.body], route);
      const alias = await raw(solo, 'GET', `/api/p/${p.id}/${route}`);
      assert.deepEqual([alias.status, alias.body], [old.status, old.body], `alias ${route}`);
    }
    const stream = await firstChunk(central, `/api/p/${p.id}/events`);
    assert.deepEqual(stream, await firstChunk(solo, '/api/events'));
    assert.deepEqual(stream, await firstChunk(solo, `/api/p/${p.id}/events`));
    assert.equal(stream.text, 'retry: 2000\n\n');
  }
  assert.deepEqual((await raw(onA, 'GET', `/api/p/${b.id}/runs`)).body, { error: 'not found' });
  assert.equal((await raw(onA, 'GET', `/api/p/${b.id}/runs`)).status, 404);
  assert.equal((await firstChunk(onA, `/api/p/${b.id}/events`)).status, 404);

  // Unprefixed project routes do not exist on the central server; the project list is not under the prefix.
  for (const p of ['/api/runs', '/api/runs/run-a', '/api/sandbox', '/api/events', '/api/board', '/api/economics', `/api/p/${a.id}/projects`]) {
    const r = p === '/api/events' ? await firstChunk(central, p) : await raw(central, 'GET', p);
    assert.equal(r.status, 404, p);
    if (r.body) assert.deepEqual(r.body, { error: 'not found' }, p);
  }
  assert.equal((await raw(central, 'POST', '/api/gates/shared/spec', { body: '{"decision":"approve"}' })).status, 404);
  assert.equal(readGate(a.root, 'shared', 'spec').status, 'pending');
  assert.equal((await raw(central, 'GET', '/api/projects')).status, 200);

  // A run that belongs to B is not found under A.
  assert.deepEqual((await raw(central, 'GET', `/api/p/${a.id}/runs/run-b`)).body, { error: 'run not found: run-b' });
  assert.equal((await raw(central, 'GET', `/api/p/${a.id}/runs/run-b`)).status, 500);
  assert.equal((await raw(central, 'GET', `/api/p/${a.id}/runs/run-b/artifact?path=spec/SPEC.md`)).status, 500);

  // A decision under A's prefix changes only A's gate file, and the same gate path works on the single-project server.
  const post = await raw(central, 'POST', `/api/p/${a.id}/gates/shared/spec`, { body: '{"decision":"approve","comment":"ok"}' });
  assert.equal(post.status, 200);
  assert.deepEqual([post.body.gate.status, post.body.gate.by, post.body.resumed], ['approved', 'dashboard', false]);
  assert.equal(readGate(a.root, 'shared', 'spec').status, 'approved');
  assert.equal(readGate(b.root, 'shared', 'spec').status, 'pending');
  const old = await raw(onB, 'POST', '/api/gates/shared/spec', { body: '{"decision":"reject","comment":"no"}' });
  assert.deepEqual([old.status, old.body.gate.status], [200, 'rejected']);
  assert.equal(readGate(a.root, 'shared', 'spec').status, 'approved');
  assert.equal((await raw(central, 'POST', `/api/p/${a.id}/gates/shared/spec`, { body: '{"decision":"approve"}' })).status, 400);
});

/** A project whose resume command records where it ran. */
function resumable(t, tag, allow) {
  const marker = path.join(tmp(t, 'marker-'), `${tag}.json`);
  const command = [process.execPath, '-e', `require('fs').writeFileSync(process.argv[1], JSON.stringify({ who: '${tag}', cwd: process.cwd(), id: process.argv[2] }))`, marker, '{id}'];
  const key = allow === undefined ? '' : `  allow_resume: ${allow}\n`;
  const p = proj(t, { yaml: `dashboard:\n${key}  resume_command: ${JSON.stringify(command)}\n` });
  for (const [id, unattended] of [['wait', true], ['human', false]]) {
    addRun(p.root, { id, status: 'awaiting_human', extra: { unattended } });
    withGates(p.root, id);
    requestGate(p.root, { id }, 'spec');
  }
  return { ...p, marker, tag };
}

const approve = (port, prefix, run) => raw(port, 'POST', `${prefix}/gates/${run}/spec`, { body: '{"decision":"approve","comment":"go"}' });
const eventTypes = (p, run) => fs.readFileSync(runPath(p.root, run, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).type);

test('board B-44 allow_resume gating and cwd', async (t) => {
  useHome(t);
  const a = resumable(t, 'A', false);
  const b = resumable(t, 'B', true);
  const u = resumable(t, 'U', undefined);
  const central = await boot(t, null, { central: true });

  const ra = await approve(central, `/api/p/${a.id}`, 'wait');
  const ru = await approve(central, `/api/p/${u.id}`, 'wait');
  const rb = await approve(central, `/api/p/${b.id}`, 'wait');
  const rh = await approve(central, `/api/p/${b.id}`, 'human');
  for (const [r, p, run] of [[ra, a, 'wait'], [ru, u, 'wait'], [rb, b, 'wait'], [rh, b, 'human']]) {
    assert.equal(r.status, 200, `${p.tag} ${run}`);
    assert.equal(r.body.gate.status, 'approved');
    assert.equal(readGate(p.root, run, 'spec').status, 'approved');
  }
  assert.equal(ra.body.resumed, false);
  assert.equal(ru.body.resumed, false);
  assert.equal(rb.body.resumed, true);
  assert.equal(rh.body.resumed, false, 'a run that is not unattended is never resumed');
  assert.ok(eventTypes(b, 'wait').includes('resume.spawned'));
  assert.ok(!eventTypes(b, 'human').includes('resume.spawned'));
  for (const p of [a, u]) assert.ok(!eventTypes(p, 'wait').includes('resume.spawned'), p.tag);

  const written = await eventually(() => fs.existsSync(b.marker) && JSON.parse(fs.readFileSync(b.marker, 'utf8')));
  assert.deepEqual([written.who, written.id], ['B', 'wait']);
  assert.equal(fs.realpathSync(written.cwd), b.root);
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(fs.existsSync(a.marker), false);
  assert.equal(fs.existsSync(u.marker), false);

  // Single-project mode: an unset key keeps today's behaviour; an explicit value is honoured.
  const cases = [['S-unset', undefined, true], ['S-false', false, false], ['S-true', true, true]];
  const falseProject = [];
  for (const [tag, allow, resumed] of cases) {
    const p = resumable(t, tag, allow);
    if (allow === false) falseProject.push(p);
    const port = await boot(t, p.root);
    const r = await approve(port, '/api', 'wait');
    assert.deepEqual([tag, r.body.resumed], [tag, resumed]);
    assert.equal(readGate(p.root, 'wait', 'spec').status, 'approved');
    assert.equal(eventTypes(p, 'wait').includes('resume.spawned'), resumed, tag);
    if (resumed) {
      const m = await eventually(() => fs.existsSync(p.marker) && JSON.parse(fs.readFileSync(p.marker, 'utf8')));
      assert.equal(fs.realpathSync(m.cwd), p.root);
    }
    const human = await approve(port, '/api', 'human');
    assert.equal(human.body.resumed, false, `${tag} not unattended`);
  }
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(fs.existsSync(falseProject[0].marker), false);
});
