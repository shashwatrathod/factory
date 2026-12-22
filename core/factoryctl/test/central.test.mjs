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
import { costPath, patchRun } from './cost-fixtures.mjs';
import { cacheKeys } from '../lib/board.mjs';
import { mock } from 'node:test';
import { appendEvents } from './cost-fixtures.mjs';
import { EventEmitter } from 'node:events';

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
  // `/api/events` is the one exception (slice 3, spec "Changes to the approved design" row 3): the All-projects stream.
  for (const p of ['/api/runs', '/api/runs/run-a', '/api/sandbox', '/api/board', '/api/economics', `/api/p/${a.id}/projects`]) {
    const r = await raw(central, 'GET', p);
    assert.equal(r.status, 404, p);
    if (r.body) assert.deepEqual(r.body, { error: 'not found' }, p);
  }
  assert.deepEqual(await firstChunk(central, '/api/events'), { status: 200, text: 'retry: 2000\n\n' });
  assert.equal((await raw(central, 'POST', '/api/events')).status, 404);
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

// ---- slice 2: board and economics routes in central mode ----------------------------------------

const writeSummary = (root, id, over = {}) => {
  fs.mkdirSync(costPath(root, id, ''), { recursive: true });
  fs.writeFileSync(costPath(root, id, 'summary.json'), JSON.stringify({ version: 1, usd: 0.5, coverage: 'full', as_of: '2026-11-03', generated: 'g', messages: 4, unpriced: [], tokens: ZERO, models: [], by_stage: {}, by_agent: {}, by_model: {}, ...over }));
};

test('board B-41 board and economics routes under /api/p', async (t) => {
  useHome(t);
  const a = proj(t);
  const b = proj(t);
  for (const [p, run] of [[a, 'run-a'], [b, 'run-b']]) {
    addRun(p.root, { id: run, task: `task of ${run}` });
    withGates(p.root, run);
    requestGate(p.root, { id: run }, 'spec');
    writeLedger(p.root, [row(`old-${run}`, 1, YESTERDAY)]);
  }
  const now = () => NOW;
  const central = await boot(t, null, { central: true, now });
  const onA = await boot(t, a.root, { now });
  const onB = await boot(t, b.root, { now });

  for (const [p, run, solo] of [[a, 'run-a', onA], [b, 'run-b', onB]]) {
    for (const route of ['board', 'economics', `runs/${run}`]) {
      const via = await raw(central, 'GET', `/api/p/${p.id}/${route}`);
      const old = await raw(solo, 'GET', `/api/${route}`);
      assert.equal(via.status, 200, route);
      assert.deepEqual([via.status, via.body], [old.status, old.body], route);
      const alias = await raw(solo, 'GET', `/api/p/${p.id}/${route}`);
      assert.deepEqual([alias.status, alias.body], [old.status, old.body], `alias ${route}`);
    }
    assert.deepEqual((await raw(central, 'GET', `/api/p/${p.id}/board`)).body.cards.map((c) => c.id), [run]);
  }
  assert.deepEqual((await raw(onA, 'GET', `/api/p/${b.id}/board`)).body, { error: 'not found' });
  assert.deepEqual((await raw(onA, 'GET', `/api/p/${b.id}/economics`)).body, { error: 'not found' });
  for (const p of ['/api/board', '/api/economics']) assert.deepEqual([(await raw(central, 'GET', p)).status, (await raw(central, 'GET', p)).body], [404, { error: 'not found' }], p);
  assert.equal((await raw(central, 'GET', `/api/p/${a.id}/projects/economics`)).status, 404);
  assert.equal((await raw(central, 'GET', `/api/p/${a.id}/board`, { token: null })).status, 401);
  assert.deepEqual((await raw(central, 'GET', `/api/p/${a.id}/runs/run-b`)).body, { error: 'run not found: run-b' });

  // The comment rule holds under the prefix, and nothing is written for a refused decision.
  const blank = await raw(central, 'POST', `/api/p/${a.id}/gates/run-a/spec`, { body: '{"decision":"reject","comment":"  "}' });
  assert.deepEqual([blank.status, blank.body], [400, { error: 'comment required' }]);
  assert.equal(readGate(a.root, 'run-a', 'spec').status, 'pending');
  const ok = await raw(central, 'POST', `/api/p/${a.id}/gates/run-a/spec`, { body: '{"decision":"reject","comment":"fix X"}' });
  assert.deepEqual([ok.status, ok.body.gate.status, ok.body.gate.comment], [200, 'rejected', 'fix X']);
  assert.equal(readGate(b.root, 'run-b', 'spec').status, 'pending');
});

test('board B-42 /api/projects/economics project column', async (t) => {
  useHome(t);
  const T = (d) => `2026-11-0${d}T10:00:00.000Z`;
  const a = proj(t);
  writeLedger(a.root, [row('a1', 1, T(1)), { ...row('a2', 3, T(2)), coverage: 'partial' }]);
  const b = proj(t);
  writeLedger(b.root, [row('b1', 2, T(3))]);
  addRun(b.root, { id: 'live', created: T(4), status: 'running' });
  writeSummary(b.root, 'live', { usd: 0.5, messages: 4, tokens: { input: 10, output: 1, cache_read: 30, cache_write_5m: 0, cache_write_1h: 0 } });
  const c = proj(t);
  fs.rmSync(c.root, { recursive: true });
  const d = proj(t);
  fs.mkdirSync(runPath(d.root, 'bad'), { recursive: true });
  fs.writeFileSync(runPath(d.root, 'bad', 'run.json'), '{ nope');

  const port = await boot(t, null, { central: true, now: () => NOW });
  const before = [a, b, d].map((p) => walkFiles(p.root));
  const res = await raw(port, 'GET', '/api/projects/economics');
  assert.equal(res.status, 200);
  const e = res.body;
  assert.deepEqual(Object.keys(e).sort(), ['as_of', 'cache_hit_rate', 'label', 'median', 'projects', 'runs', 'totals']);
  assert.equal(e.label, `Estimate from API list prices as of ${e.as_of}`);
  assert.deepEqual(e.runs.map((r) => [r.run, r.project, r.project_name]), [
    ['live', b.id, path.basename(b.root)], ['b1', b.id, path.basename(b.root)], ['a2', a.id, path.basename(a.root)], ['a1', a.id, path.basename(a.root)],
  ]);
  assert.ok('usd' in e.runs[0] && 'task' in e.runs[0] && 'created' in e.runs[0], 'rows keep the reportData fields');
  assert.equal(e.totals.runs, 4);
  assert.equal(e.totals.usd, 6.5);
  assert.deepEqual([e.totals.tokens.input, e.totals.tokens.cache_read], [13, 30]);
  assert.equal(e.cache_hit_rate, 30 / 43);
  assert.deepEqual(e.median, { usd: 1, messages: 1, over: 3, excluded: 1 });
  assert.deepEqual(e.projects.map((p) => [p.id, p.name, p.available, typeof p.error, p.as_of === e.as_of]), [
    [a.id, path.basename(a.root), true, 'object', true], [b.id, path.basename(b.root), true, 'object', true],
    [c.id, path.basename(c.root), false, 'object', false], [d.id, path.basename(d.root), true, 'string', false],
  ]);
  for (const p of e.projects) assert.deepEqual(Object.keys(p).sort(), ['as_of', 'available', 'error', 'id', 'name'], p.id);
  assert.deepEqual([e.projects[0].error, e.projects[2].error, e.projects[2].as_of, e.projects[3].as_of], [null, null, null, null]);
  assert.ok(!e.projects[3].error.includes(d.root), 'an error text carries no path');
  assert.ok(!JSON.stringify(e).includes(a.root), 'no path is returned');
  assert.deepEqual([a, b, d].map((p) => walkFiles(p.root)), before, 'the call writes nothing');
  assert.deepEqual((await raw(port, 'GET', '/api/projects/economics', { token: null })).body, { error: 'missing or wrong token' });
  assert.equal((await raw(port, 'GET', '/api/projects/economics', { token: null })).status, 401);
  assert.equal((await raw(port, 'POST', '/api/projects/economics', { body: '{}' })).status, 404);
  // The per-project route keeps the 500 on a corrupt run.
  assert.equal((await raw(port, 'GET', `/api/p/${d.id}/economics`)).status, 500);
  assert.equal((await raw(port, 'GET', `/api/p/${a.id}/economics`)).status, 200);

  const solo = await boot(t, a.root, { now: () => NOW });
  const one = await raw(solo, 'GET', '/api/projects/economics');
  assert.equal(one.status, 200);
  assert.deepEqual(Object.keys(one.body).sort(), Object.keys(e).sort());
  assert.deepEqual(one.body.runs.map((r) => r.run), ['a2', 'a1']);
  assert.deepEqual(one.body.projects.map((p) => p.id), [projectId(a.root)]);
  assert.equal(one.body.totals.usd, 4);
  assert.equal((await raw(solo, 'GET', '/api/projects/economics', { token: null })).status, 401);
});

test('board B-43 project A never reads project B', async (t) => {
  useHome(t);
  const a = proj(t);
  const b = proj(t);
  addRun(a.root, { id: 'run-a', status: 'running', task: 'task of a' });
  addRun(a.root, { id: 'shared', status: 'running', task: 'shared in A' });
  addRun(b.root, { id: 'run-b', status: 'done', task: 'task of b' });
  addRun(b.root, { id: 'shared', status: 'done', task: 'shared in B' });
  writeSummary(a.root, 'run-a', { usd: 0.3 });
  writeSummary(b.root, 'shared', { usd: 0.9 });
  for (const p of [a, b]) {
    fs.mkdirSync(runPath(p.root, 'shared', 'spec'), { recursive: true });
    fs.writeFileSync(runPath(p.root, 'shared', 'spec', 'SPEC.md'), '# spec\n');
    withGates(p.root, 'shared');
    requestGate(p.root, { id: 'shared' }, 'spec');
  }
  for (const [p, id] of [[a, 'run-a'], [b, 'run-b']]) {
    withGates(p.root, id);
    fs.mkdirSync(runPath(p.root, id, 'spec'), { recursive: true });
    fs.writeFileSync(runPath(p.root, id, 'spec', 'SPEC.md'), '# spec\n');
  }
  const port = await boot(t, null, { central: true, stampMs: 50 });

  const touched = [];
  let recording = false;
  for (const name of ['readFileSync', 'readdirSync', 'statSync', 'existsSync', 'openSync', 'realpathSync']) {
    const original = fs[name];
    t.mock.method(fs, name, function (...args) {
      if (recording) touched.push(String(args[0]));
      return original.apply(this, args);
    });
  }
  const hold = (p) => new Promise((resolve) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: p, headers: { 'x-factory-token': TOKEN } }, (res) => { res.resume(); setTimeout(() => { req.destroy(); resolve(res.statusCode); }, 200); });
    req.on('error', () => {});
    req.end();
  });
  const visit = async (me, other, ownRun, otherRun, decide) => {
    touched.length = 0;
    recording = true;
    const out = {};
    try {
      const pre = `/api/p/${me.id}`;
      out.board = await raw(port, 'GET', `${pre}/board`);
      for (const r of ['runs', `runs/${ownRun}`, 'runs/shared', `runs/${ownRun}/artifact?path=spec/SPEC.md`, 'economics']) assert.equal((await raw(port, 'GET', `${pre}/${r}`)).status, 200, r);
      out.foreign = await raw(port, 'GET', `${pre}/runs/${otherRun}`);
      const far = encodeURIComponent(`../../../../..${other.root}/.factory/runs/${otherRun}/run.json`);
      out.traversal = await raw(port, 'GET', `${pre}/runs/${ownRun}/artifact?path=${far}`);
      out.post = await raw(port, 'POST', `${pre}/gates/shared/spec`, { body: JSON.stringify({ decision: decide, comment: 'because' }) });
      if (decide === 'approve') assert.equal(await hold(`${pre}/events`), 200);
    } finally {
      recording = false;
    }
    assert.deepEqual(touched.filter((p) => p.startsWith(other.root)), [], `${me.id} touched ${other.id}`);
    assert.ok(touched.some((p) => p.startsWith(me.root)), 'the recorder sees reads');
    assert.equal(out.board.status, 200);
    assert.deepEqual(out.foreign.body, { error: `run not found: ${otherRun}` });
    assert.equal(out.foreign.status, 500);
    assert.deepEqual([out.traversal.status, out.traversal.body], [404, { error: 'not found' }]);
    assert.equal(out.post.status, 200);
    return out.board.body;
  };

  const boardA = await visit(a, b, 'run-a', 'run-b', 'approve');
  assert.deepEqual(boardA.cards.map((c) => c.id).sort(), ['run-a', 'shared']);
  const boardB = await visit(b, a, 'run-b', 'run-a', 'reject');
  assert.deepEqual(boardB.cards.map((c) => c.id).sort(), ['run-b', 'shared']);
  assert.equal(readGate(a.root, 'shared', 'spec').status, 'approved');
  assert.equal(readGate(b.root, 'shared', 'spec').status, 'rejected');

  const pick = async (p, id) => (await raw(port, 'GET', `/api/p/${p.id}/board`)).body.cards.find((c) => c.id === id);
  const view = async () => [await pick(a, 'shared'), await pick(b, 'shared')].map((c) => [c.title, c.status, c.cost?.usd ?? null]);
  assert.deepEqual(await view(), [['shared in A', 'running', null], ['shared in B', 'done', 0.9]]);
  patchRun(a.root, 'shared', { status: 'done', task: 'shared in A, finished' });
  assert.deepEqual(await view(), [['shared in A, finished', 'done', null], ['shared in B', 'done', 0.9]]);
  patchRun(b.root, 'shared', { status: 'running' });
  writeSummary(a.root, 'shared', { usd: 0.1 });
  assert.deepEqual(await view(), [['shared in A, finished', 'done', 0.1], ['shared in B', 'running', 0.9]]);
  assert.deepEqual((await pick(a, 'run-a')).cost.usd, 0.3);
  assert.equal(await pick(a, 'run-b'), undefined);

  const keys = cacheKeys().filter((k) => k.endsWith('\0shared'));
  assert.deepEqual(keys.map((k) => k.split('\0')[0]).sort(), [a.root, b.root].sort(), 'one entry per project, each keyed on its root');
});

/** An open event stream; `text` grows as chunks arrive. */
function stream(t, port, p) {
  const s = { text: '' };
  s.ready = new Promise((resolve) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: p, headers: { 'x-factory-token': TOKEN } }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (d) => { s.text += d; resolve(); });
    });
    req.on('error', () => {});
    req.end();
    t.after(() => req.destroy());
  });
  return s;
}
const times = (s, needle) => s.text.split(needle).length - 1;
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** A stand-in cost child that exits at once, so the poller has nothing to wait for. */
const quietChild = () => {
  const e = new EventEmitter();
  e.kill = () => {};
  setImmediate(() => e.emit('close', 0));
  return e;
};

test('board B-45 central SSE changed:project for running, gate and PR projects, cost event', async (t) => {
  useHome(t);
  const a = proj(t);
  const b = proj(t);
  const c = proj(t);
  const d = proj(t);
  const e = proj(t);
  const f = proj(t);
  addRun(a.root, { id: 'a1', status: 'running' });
  writeSummary(a.root, 'a1');
  addRun(b.root, { id: 'b1', status: 'done' });
  addRun(c.root, { id: 'c1', status: 'running' });
  addRun(d.root, { id: 'd1', status: 'awaiting_human' });
  withGates(d.root, 'd1');
  requestGate(d.root, { id: 'd1' }, 'spec');
  addRun(e.root, { id: 'e1', status: 'pr_open' });
  for (const [id, status] of [['f-done', 'done'], ['f-blocked', 'blocked'], ['f-failed', 'failed']]) addRun(f.root, { id, status });

  const opts = { stampMs: 50, tickMs: 50, pingMs: 300, refresh: quietChild };
  const port = await boot(t, null, { central: true, ...opts });
  const single = await boot(t, a.root, opts);
  const stats = [];
  const real = fs.statSync;
  const spy = mock.method(fs, 'statSync', (...args) => { stats.push(String(args[0])); return real.apply(fs, args); });
  t.after(() => spy.mock.restore());

  const c1 = stream(t, port, '/api/events');
  const c2 = stream(t, port, `/api/p/${b.id}/events`);
  const s = stream(t, single, '/api/events');
  await Promise.all([c1.ready, c2.ready, s.ready]);
  const changed = (id) => `data: changed:${id}\n\n`;
  const got = (client, id, n = 1) => times(client, changed(id)) >= n;
  const then = async (client, id, act) => {
    const before = times(client, changed(id));
    await act();
    await eventually(() => times(client, changed(id)) > before, 5000);
  };

  await eventually(() => [a, d, e].every((p) => got(c1, p.id)) && got(c2, b.id));
  assert.equal(times(c1, 'event: cost'), 0, 'nothing for cost on connect');
  await nap(200);
  for (const p of [b, f]) assert.equal(times(c1, changed(p.id)), 0, 'done, blocked and failed only: not tracked on the All stream');
  for (const p of [a, d, e, f]) assert.equal(times(c2, changed(p.id)), 0, "a project stream carries only its own project");
  assert.equal(times(c1, 'changed:'), times(c1, 'data: changed:'), 'no bare changed on the central stream');
  assert.equal(times(c1, changed(a.id)), 1, 'one push when a project becomes tracked');

  await then(c1, a.id, () => appendEvents(a.root, 'a1', [{ ts: '2026-12-01T10:05:00.000Z', type: 'note', data: {} }]));
  await then(c2, b.id, () => patchRun(b.root, 'b1', { task: 'changed' }));
  patchRun(f.root, 'f-done', { task: 'changed' });
  const posted = await raw(port, 'POST', `/api/p/${d.id}/gates/d1/spec`, { body: JSON.stringify({ decision: 'approve' }) });
  assert.equal(posted.status, 200);
  await eventually(() => times(c1, changed(d.id)) >= 2);
  await then(c1, e.id, () => appendEvents(e.root, 'e1', [{ ts: '2026-12-01T10:05:00.000Z', type: 'note', data: {} }]));
  await nap(250);
  assert.equal(times(c1, changed(b.id)) + times(c1, changed(f.id)), 0);
  assert.equal(times(c2, changed(a.id)) + times(c2, changed(d.id)) + times(c2, changed(e.id)), 0);
  assert.deepEqual(stats.filter((p) => p.startsWith(f.root + path.sep)), [], 'nothing under an untracked project is stat-ed');
  spy.mock.restore();

  // Cost: once per change, tagged with the project, sorted; nothing for state.json alone.
  const cost = (id, runs) => `event: cost\ndata: ${JSON.stringify({ project: id, runs })}\n\n`;
  writeSummary(a.root, 'a1', { usd: 0.9 });
  const later = new Date(Date.now() + 20000);
  fs.utimesSync(costPath(a.root, 'a1', 'summary.json'), later, later);
  await eventually(() => times(c1, cost(a.id, ['a1'])) >= 1 && s.text.includes('event: cost\ndata: {"runs":["a1"]}\n\n'));
  await nap(250);
  assert.equal(times(c1, cost(a.id, ['a1'])), 1);
  assert.equal(times(c1, 'event: cost'), 1);
  assert.equal(times(c2, 'event: cost'), 0);
  assert.equal(times(s, 'event: cost'), 1);
  assert.ok(!s.text.includes('changed:') && s.text.includes('data: changed\n\n'), 'single-project mode keeps the bare message');
  fs.writeFileSync(costPath(a.root, 'a1', 'state.json'), '{"version":1}');
  await nap(250);
  assert.equal(times(c1, 'event: cost'), 1, 'state.json alone sends nothing');

  // A folder that vanishes is dropped without an error; the stream keeps going.
  fs.rmSync(c.root, { recursive: true });
  await nap(200);
  await then(c1, a.id, () => appendEvents(a.root, 'a1', [{ ts: '2026-12-01T10:06:00.000Z', type: 'note', data: {} }]));
  assert.equal((await raw(port, 'GET', '/api/projects')).status, 200);

  // A project that gains a live run, or is added, is stamped within a tick.
  await then(c1, f.id, () => patchRun(f.root, 'f-blocked', { status: 'running' }));
  const g = proj(t);
  await then(c1, g.id, () => addRun(g.root, { id: 'g1', status: 'running' }));

  // A project whose last live run has ended, with no open view, stops being stamped.
  patchRun(a.root, 'a1', { status: 'done' });
  await nap(300);
  const settled = times(c1, changed(a.id));
  appendEvents(a.root, 'a1', [{ ts: '2026-12-01T10:07:00.000Z', type: 'note', data: {} }]);
  await nap(300);
  assert.equal(times(c1, changed(a.id)), settled);

  for (const client of [c1, c2, s]) assert.ok(times(client, ': ping\n\n') >= 1, 'ping reaches every client');
});

// ---- slice 6: the central page ---------------------------------------------------------------------

const DASH = new URL('../dashboard/', import.meta.url).pathname;
const REPO = new URL('../../../', import.meta.url).pathname;
const REMOVED = ['index.html', 'app.js', 'styles.css'];
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

/** A static file as bytes, no token. */
async function page(port, name) {
  const res = await fetch(`http://127.0.0.1:${port}${name}`);
  return { status: res.status, type: res.headers.get('content-type'), bytes: Buffer.from(await res.arrayBuffer()) };
}

test('board B-47 central serves board not classic, docs', async (t) => {
  useHome(t);
  const board = fs.readFileSync(path.join(DASH, 'board.html'));
  const files = fs.readdirSync(DASH).filter((f) => /\.(html|js|css)$/.test(f));
  assert.ok(files.includes('nav.js') && files.includes('projects.js'), 'the new modules exist');

  const central = await boot(t, null, { central: true });
  for (const url of ['/', '/board.html']) {
    const res = await page(central, url);
    assert.equal(res.status, 200, url);
    assert.equal(res.type, 'text/html; charset=utf-8', url);
    assert.equal(Buffer.compare(res.bytes, board), 0, `${url} is the board page`);
    const html = res.bytes.toString();
    assert.ok(html.includes('<script src="board.js" type="module"></script>'), url);
    assert.ok(html.includes('<script src="nav.js" type="module"></script>'), url);
    assert.ok(/id="nav"/.test(html), 'the page has a place for the nav bar');
    assert.ok(!/classic view/i.test(html), 'no Classic view link');
  }
  for (const name of files.filter((f) => !REMOVED.includes(f))) {
    const res = await page(central, `/${name}`);
    assert.equal(res.status, 200, name);
    assert.equal(Buffer.compare(res.bytes, fs.readFileSync(path.join(DASH, name))), 0, name);
  }
  for (const name of ['nav.js', 'projects.js', 'board.js']) assert.ok((await page(central, `/${name}`)).status === 200, name);
  for (const name of REMOVED) {
    const res = await page(central, `/${name}`);
    assert.equal(res.status, 404, name);
    assert.deepEqual(JSON.parse(res.bytes), { error: 'not found' }, name);
  }
  assert.equal((await page(central, '/markdown.js')).status, 200);
  assert.ok(!/classic view/i.test(fs.readFileSync(path.join(DASH, 'projects.js'), 'utf8')), 'the All view has no classic link');

  // The single-project server: board at `/`, the removed classic files gone.
  const { root } = setup(t);
  const single = await boot(t, root);
  for (const url of ['/', '/board.html']) assert.equal(Buffer.compare((await page(single, url)).bytes, board), 0, url);
  for (const name of REMOVED) assert.equal((await page(single, `/${name}`)).status, 404, name);
  assert.equal((await page(single, '/markdown.js')).status, 200);
  assert.equal((await page(single, '/nav.js')).status, 200);
  assert.equal((await page(single, '/projects.js')).status, 200);

  // The docs.
  const config = read('docs/CONFIG.md');
  assert.match(config, /`dashboard` and `dashboard --all` serve the same page files/);
  assert.match(config, /classic page was removed/);
  for (const re of [/projects add/, /projects list/, /projects remove/, /~\/\.factory\/projects\.json/, /FACTORY_HOME/, /dashboard\.allow_resume/, /#p=<id>/, /#all/, /640 px/]) assert.match(config, re);
  assert.match(config, /allow_resume[^\n]*`false` for `dashboard --all`/);
  assert.match(read('docs/LIMITS.md'), /allow_resume/);
  assert.match(read('docs/ARCHITECTURE.md'), /dashboard --all/);
  assert.match(read('docs/ARCHITECTURE.md'), /nav\.js/);
  assert.match(read('src/skills/dashboard/SKILL.md'), /--all/);
  assert.match(read('src/skills/dashboard/SKILL.md'), /single-project only/);
  assert.match(read('src/skills/init/SKILL.md'), /init-write[^\n]*registers/);
  // The older docs patterns (B-68) are still there.
  for (const re of [/pricing\.models\.<id>\.<kind>/, /per million tokens/, /cache_write_5m/, /field by field/, /doctor/]) assert.match(config, re);
  for (const re of [/cost\//, /\.factory\/ledger\.jsonl/, /## Cost/, /incremental/, /per machine/]) assert.match(read('docs/ARCHITECTURE.md'), re);

  // The dist trees carry the same files and skill text.
  for (const target of ['claude', 'antigravity']) {
    for (const name of files) assert.equal(Buffer.compare(fs.readFileSync(path.join(REPO, 'dist', target, 'dashboard', name)), fs.readFileSync(path.join(DASH, name))), 0, `dist/${target}/${name}`);
    const skill = read(`dist/${target}/skills/${target === 'claude' ? '' : 'factory-'}dashboard/SKILL.md`);
    assert.match(skill, /--all/);
    assert.match(skill, /single-project only/);
  }
});
