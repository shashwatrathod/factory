import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createServer } from '../lib/dashboard.mjs';
import { addProject } from '../lib/projects.mjs';
import { setup, tmp, addRun, appendEvents, costPath, runPath, fxBasic } from './cost-fixtures.mjs';

const TOKEN = 'test-token';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const eventually = async (fn, ms = 8000, what = 'condition') => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(15);
  }
};

async function boot(t, root, opts) {
  const made = createServer(root, TOKEN, opts);
  await new Promise((r) => made.server.listen(0, '127.0.0.1', r));
  t.after(() => { made.server.closeAllConnections(); made.server.close(); });
  return { ...made, port: made.server.address().port };
}

/** GET returning `{ status, body, ms }`. */
function get(port, p, token = TOKEN) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port, path: p, headers: { 'x-factory-token': token } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text), ms: Date.now() - started }));
    }).on('error', reject);
  });
}

/** An open event stream. `text` grows as chunks arrive; `ready` resolves with the first one. */
function sse(t, port, p, token = TOKEN) {
  const c = { text: '', closed: false };
  c.ready = new Promise((resolve) => {
    c.req = http.request({ hostname: '127.0.0.1', port, path: p, headers: { 'x-factory-token': token } }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (d) => { c.text += d; resolve(); });
    });
    c.req.on('error', () => {});
    c.req.end();
  });
  c.close = () => { c.closed = true; c.req.destroy(); };
  t.after(c.close);
  return c;
}

const count = (text, needle) => text.split(needle).length - 1;

/** A real child process that runs `script` under node and is killed when the test ends. */
function child(t, script, { stdio = ['ignore', 'ignore', 'pipe'] } = {}) {
  const p = spawn(process.execPath, ['-e', script], { stdio });
  t.after(() => p.kill('SIGKILL'));
  return p;
}
const LASTS = (ms) => `setTimeout(() => {}, ${ms})`;
const HANG = 'setInterval(() => {}, 1000)';
const SPIN = 'for (;;) {}';
const FAILS = (message) => `process.stderr.write(${JSON.stringify(message)}, () => process.exit(1))`;

const gone = (pid) => { try { process.kill(pid, 0); return false; } catch { return true; } };

function writeSummary(root, id, usd = 0.5) {
  fs.mkdirSync(costPath(root, id, ''), { recursive: true });
  fs.writeFileSync(costPath(root, id, 'summary.json'), JSON.stringify({ version: 1, usd, coverage: 'full', as_of: '2026-11-03', generated: 'g', messages: 1, unpriced: [], tokens: {}, models: [], by_stage: {}, by_agent: {}, by_model: {} }));
}
/** Rewrites a summary and moves its mtime, so the change is seen even on a coarse clock. */
function touchSummary(root, id, usd, secondsAhead) {
  writeSummary(root, id, usd);
  const when = new Date(Date.now() + secondsAhead * 1000);
  fs.utimesSync(costPath(root, id, 'summary.json'), when, when);
}

test('board B-17 SSE cost event, changed, ping', async (t) => {
  const { root } = setup(t);
  addRun(root, { id: 'r1' });
  addRun(root, { id: 'r2' });
  writeSummary(root, 'r1');
  writeSummary(root, 'r2');
  const { port } = await boot(t, root, { stampMs: 40, pingMs: 250, tickMs: 3600000, refresh: () => child(t, LASTS(1)) });
  const c = sse(t, port, '/api/events');
  await c.ready;
  await eventually(() => c.text.includes('data: changed\n\n'), 3000, 'the first changed');
  await sleep(150);
  assert.ok(!c.text.includes('event: cost'), 'nothing for cost on connect');
  const mark = () => { const n = c.text.length; return () => c.text.slice(n); };

  let since = mark();
  touchSummary(root, 'r1', 0.6, 10);
  await eventually(() => since().includes('event: cost'), 3000, 'the cost event');
  await sleep(200);
  assert.equal(count(since(), 'event: cost'), 1, 'once per change');
  assert.ok(since().includes('event: cost\ndata: {"runs":["r1"]}\n\n'));
  assert.ok(!since().includes('data: changed'), 'a cost change is not a run change');

  since = mark();
  touchSummary(root, 'r2', 0.7, 20);
  touchSummary(root, 'r1', 0.8, 30);
  await eventually(() => since().includes('event: cost'), 3000, 'the joint cost event');
  await sleep(200);
  assert.equal(count(since(), 'event: cost'), 1, 'two runs in one tick give one event');
  assert.ok(since().includes('event: cost\ndata: {"runs":["r1","r2"]}\n\n'), since());

  since = mark();
  fs.writeFileSync(costPath(root, 'r1', 'state.json'), '{"version":1}');
  await sleep(250);
  assert.ok(!since().includes('event: cost'), 'state.json alone sends nothing');
  assert.ok(!since().includes('data: changed'));

  since = mark();
  appendEvents(root, 'r1', [{ ts: '2026-12-01T10:05:00.000Z', type: 'note', data: {} }]);
  await eventually(() => since().includes('data: changed\n\n'), 3000, 'changed for events.jsonl');
  assert.ok(!since().includes('changed:'), 'single-project mode keeps the bare message');
  since = mark();
  fs.writeFileSync(`${root}/.factory/runs/r2/run.json`, fs.readFileSync(`${root}/.factory/runs/r2/run.json`, 'utf8').replace('a task', 'a task!'));
  await eventually(() => since().includes('data: changed\n\n'), 3000, 'changed for run.json');
  assert.ok(!since().includes('event: cost'));

  // Pings reach every client, also on the project-prefixed stream of the single project.
  const other = sse(t, port, `/api/p/${(await get(port, '/api/projects')).body.projects[0].id}/events`);
  await other.ready;
  await eventually(() => count(c.text, ': ping\n\n') >= 2 && count(other.text, ': ping\n\n') >= 1, 3000, 'pings');
});

test('board B-18 poller gating and round robin', async (t) => {
  const { root } = setup(t);
  for (const [id, status] of [['r1', 'running'], ['r2', 'running'], ['r3', 'awaiting_human'], ['r4', 'done'], ['bad id', 'running']]) addRun(root, { id, status });
  const calls = [];
  let alive = 0;
  let overlap = 0;
  const refresh = (id, dir) => {
    calls.push([id, dir]);
    alive++;
    overlap = Math.max(overlap, alive);
    const p = child(t, LASTS(40));
    p.on('close', () => { alive--; });
    return p;
  };
  const { port } = await boot(t, root, { tickMs: 30, stampMs: 30, refresh });

  await sleep(300);
  assert.equal(calls.length, 0, 'no child without a client');
  assert.deepEqual((await get(port, '/api/board')).body.poller, { state: 'idle', last_tick: null, current: null });

  const c = sse(t, port, '/api/events');
  await c.ready;
  await eventually(() => calls.length >= 5, 8000, 'five refreshes');
  assert.deepEqual(calls.slice(0, 5).map((x) => x[0]), ['r1', 'r2', 'r1', 'r2', 'r1']);
  assert.ok(calls.every(([, dir]) => dir === root), 'refresh(runId, root)');
  assert.equal(overlap, 1, 'one child at a time');
  const poller = (await get(port, '/api/board')).body.poller;
  assert.ok(['ok', 'error'].includes(poller.state));
  assert.equal(typeof poller.last_tick, 'string');

  c.close();
  await eventually(() => alive === 0, 3000, 'the child to exit');
  await sleep(150);
  const after = calls.length;
  await sleep(350);
  assert.equal(calls.length, after, 'no child after the client left');
  assert.deepEqual([...new Set(calls.map((x) => x[0]))].sort(), ['r1', 'r2']);
  assert.equal((await get(port, '/api/board')).body.poller.current, null);
});

for (const tree of ['claude', 'antigravity']) {
  test(`board B-19 bundled dashboard refreshes cost via the CLI (${tree})`, async (t) => {
    const fx = fxBasic(t);
    const bin = fileURLToPath(new URL(`../../../dist/${tree}/bin/factoryctl.mjs`, import.meta.url));
    const server = spawn(process.execPath, [bin, 'dashboard', '--port', '0'], { cwd: fx.root, env: { ...process.env, CLAUDE_CONFIG_DIR: fx.claudeDir }, stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(() => server.kill('SIGKILL'));
    let out = '';
    let err = '';
    server.stdout.on('data', (d) => { out += d; });
    server.stderr.on('data', (d) => { err += d; });
    const url = await eventually(() => out.match(/http:\/\/localhost:(\d+)\/\?t=(\S+)/), 10000, 'the dashboard to print its address');
    const [, port, token] = url;
    const c = sse(t, Number(port), '/api/events', token);
    await c.ready;
    await eventually(() => c.text.includes('event: cost'), 12000, 'a cost event');
    assert.ok(c.text.includes(`"runs":["${fx.id}"]`), c.text);
    assert.ok(fs.existsSync(costPath(fx.root, fx.id, 'summary.json')));
    const card = await eventually(async () => {
      const board = (await get(Number(port), '/api/board', token)).body;
      const found = board.cards.find((x) => x.id === fx.id);
      return found?.cost_refresh?.state === 'ok' ? found : null;
    }, 5000, 'cost_refresh ok');
    assert.ok(card.cost.usd > 0);
    assert.equal(err, '');
  });
}

test('board B-20 hung child killed, skipped, requests answer', async (t) => {
  const { root } = setup(t);
  addRun(root, { id: 'r1' });
  addRun(root, { id: 'r2' });
  const calls = [];
  const kids = [];
  const refresh = (id) => {
    calls.push({ id, at: Date.now() });
    const n = calls.filter((c) => c.id === id).length;
    const p = child(t, id === 'r1' ? (n === 1 ? HANG : SPIN) : LASTS(20));
    kids.push(p);
    return p;
  };
  const made = await boot(t, root, { tickMs: 30, stampMs: 30, killMs: 200, skipMs: 1000, refresh });
  const c = sse(t, made.port, '/api/events');
  await c.ready;

  const slowest = [];
  const card = await eventually(async () => {
    const res = await get(made.port, '/api/board');
    slowest.push(res.ms);
    const found = res.body.cards.find((x) => x.id === 'r1');
    return found?.cost_refresh?.state === 'timeout' ? { found, poller: res.body.poller } : null;
  }, 5000, 'the timeout');
  assert.ok(Math.max(...slowest) < 250, `board answered in ${Math.max(...slowest)} ms while a child was alive`);
  assert.equal(card.found.cost_refresh.error, 'killed after 200 ms');
  assert.equal(typeof card.found.cost_refresh.at, 'string');
  assert.equal(card.poller.state, 'error');
  await eventually(() => gone(kids[0].pid), 2000, 'the hung child to die');

  await eventually(() => calls.some((x) => x.id === 'r2'), 3000, 'the second run to get its turn');
  const firstR1 = calls.find((x) => x.id === 'r1').at;
  await eventually(() => calls.filter((x) => x.id === 'r1').length === 2, 5000, 'the retry of r1');
  assert.ok(calls.filter((x) => x.id === 'r1')[1].at - firstR1 >= 1100, 'skipped for skipMs after the kill');
  assert.ok(calls.filter((x) => x.id === 'r2').length >= 1);

  const spinner = kids.at(-1);
  assert.ok(!gone(spinner.pid));
  assert.ok((await get(made.port, '/api/board')).ms < 250, 'answers while a busy-looping child is alive');
  made.server.close();
  await eventually(() => gone(spinner.pid), 1000, 'close to kill the live child');
  // The client is still connected, so only cleared timers keep the poller from starting r2 again.
  const started = calls.length;
  await sleep(300);
  assert.equal(calls.length, started, 'closing clears the poller timer');
});

test('board B-21 busy and failed exits recorded and retried', async (t) => {
  const { root } = setup(t);
  addRun(root, { id: 'r1' });
  const busy = 'error: cost refresh for run r1 is busy (another process holds cost/refresh.lock); try again';
  const long = `error: ${'x'.repeat(300)}`;
  const scripts = [FAILS(`${busy}\n`), FAILS(`${long}\nsecond line\n`), LASTS(10)];
  let calls = 0;
  const refresh = () => child(t, scripts[Math.min(calls++, scripts.length - 1)]);
  const { port } = await boot(t, root, { tickMs: 250, stampMs: 40, refresh });
  const c = sse(t, port, '/api/events');
  await c.ready;
  const seen = [];
  const observe = async () => {
    const res = (await get(port, '/api/board')).body;
    const now = res.cards[0].cost_refresh;
    if (now && seen.at(-1)?.refresh.state !== now.state) seen.push({ refresh: now, poller: res.poller.state });
    return seen.length >= 3 || calls > 6;
  };
  await eventually(observe, 8000, 'three states');
  assert.deepEqual(seen.map((s) => s.refresh.state), ['busy', 'failed', 'ok']);
  assert.match(seen[0].refresh.error, /is busy/);
  assert.equal(seen[1].refresh.error, long.slice(0, 200));
  assert.equal(seen[1].refresh.error.length, 200);
  assert.equal(seen[2].refresh.error, null);
  assert.deepEqual(seen.map((s) => s.poller), ['error', 'error', 'ok']);
  assert.ok(calls >= 3, 'neither failure skipped the run');
});

test('board B-18 a run with no cost summary gets one refresh when nothing is running', async (t) => {
  const { root } = setup(t);
  for (const [id, status] of [['w1', 'awaiting_human'], ['p1', 'pr_open'], ['d1', 'done'], ['priced', 'done']]) addRun(root, { id, status });
  writeSummary(root, 'priced');
  const calls = [];
  const refresh = (id) => { calls.push(id); return child(t, LASTS(10)); };
  const { port } = await boot(t, root, { tickMs: 30, stampMs: 30, refresh });
  await sleep(250);
  assert.equal(calls.length, 0, 'no child without a client');
  const c = sse(t, port, '/api/events');
  await c.ready;
  await eventually(() => calls.length >= 3, 8000, 'one look at each unpriced run');
  await sleep(400);
  assert.deepEqual(calls, ['d1', 'p1', 'w1'], 'run order, the priced run is left alone, and each run is looked at once');
  c.close();
});

test('board B-46 poller per project, one child overall', async (t) => {
  const home = tmp(t, 'home-');
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = home;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const mk = (runs) => {
    const { root } = setup(t);
    for (const [id, status] of runs) addRun(root, { id, status });
    return { root, id: addProject(root).project.id };
  };
  const a = mk([['a2', 'running'], ['shared', 'running'], ['a-done', 'done']]);
  const b = mk([['b1', 'running'], ['shared', 'running'], ['b-wait', 'awaiting_human']]);
  const c = mk([['c1', 'awaiting_human']]);

  const calls = [];
  let alive = 0;
  let overlap = 0;
  const refresh = (id, dir) => {
    calls.push([dir === a.root ? 'A' : dir === b.root ? 'B' : 'C', id]);
    alive++;
    overlap = Math.max(overlap, alive);
    const p = child(t, dir === a.root && id === 'shared' ? HANG : LASTS(150));
    p.on('close', () => { alive--; });
    return p;
  };
  const { port } = await boot(t, null, { central: true, tickMs: 30, stampMs: 30, killMs: 250, skipMs: 600000, refresh });
  const board = async (p) => (await get(port, `/api/p/${p.id}/board`)).body;

  await sleep(300);
  assert.equal(calls.length, 0, 'no child without a client');

  const own = sse(t, port, `/api/p/${a.id}/events`);
  await own.ready;
  await eventually(() => calls.length >= 1, 3000, 'the first child');
  assert.equal((await board(b)).poller.current, null, 'B reports no current run while A has a child');
  assert.equal((await board(a)).poller.current, 'a2', "A's board names the run being refreshed");
  await eventually(() => calls.length >= 4, 8000, 'four children');
  assert.ok(calls.every(([p]) => p === 'A'), `only A's runs: ${JSON.stringify(calls)}`);
  assert.deepEqual(calls.slice(0, 3), [['A', 'a2'], ['A', 'shared'], ['A', 'a2']]);

  const all = sse(t, port, '/api/events');
  await all.ready;
  const from = calls.length;
  await eventually(() => calls.length - from >= 5, 8000, 'five children with both streams open');
  const bCalls = calls.slice(from).filter(([p]) => p === 'B').map(([, id]) => id);
  assert.deepEqual(bCalls.slice(0, 2), ['b1', 'shared']);
  // Registry then run order, round-robin: A's skipped run is passed over and the cycle repeats across projects.
  const cycle = ['A a2', 'B b1', 'B shared'];
  const names = [calls[from - 1], ...calls.slice(from)].map(([p, id]) => `${p} ${id}`);
  names.slice(1, 5).forEach((n, i) => assert.equal(n, cycle[(cycle.indexOf(names[i]) + 1) % 3], `step ${i}: ${names.join(', ')}`));
  assert.equal(overlap, 1, 'two children never alive at once across projects');
  assert.ok(calls.every(([p, id]) => !(p === 'C' || id === 'a-done' || id === 'b-wait' || id === 'c1')), 'only running runs');

  const cardOf = async (p, id) => (await board(p)).cards.find((x) => x.id === id);
  await eventually(async () => (await cardOf(b, 'shared')).cost_refresh, 3000, "B's shared run to finish its refresh");
  assert.equal((await cardOf(a, 'shared')).cost_refresh.state, 'timeout');
  assert.equal((await cardOf(b, 'shared')).cost_refresh.state, 'ok', "A's timeout does not mark B's run with the same id");
  assert.equal((await cardOf(b, 'b1')).cost_refresh.state, 'ok');
  assert.equal((await cardOf(c, 'c1')).cost_refresh, null);

  own.close();
  all.close();
  await eventually(() => alive === 0, 3000, 'the last child to exit');
  await sleep(150);
  const after = calls.length;
  await sleep(350);
  assert.equal(calls.length, after, 'no child after both clients left');
});

test('board B-12 run detail card carries the same cost_refresh as the board card', async (t) => {
  const home = tmp(t, 'home-');
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = home;
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const { root } = setup(t);
  addRun(root, { id: 'r1' });
  fs.mkdirSync(runPath(root, 'r1', 'gates'), { recursive: true });
  const id = addProject(root).project.id;
  const busy = 'error: cost refresh for run r1 is busy (another process holds cost/refresh.lock); try again';
  // Each server's first child fails with busy, later ones succeed.
  const refreshing = () => { let calls = 0; return () => child(t, calls++ === 0 ? FAILS(`${busy}\n`) : LASTS(10)); };
  const single = await boot(t, root, { tickMs: 400, stampMs: 40, refresh: refreshing() });
  const central = await boot(t, null, { central: true, tickMs: 400, stampMs: 40, refresh: refreshing() });
  sse(t, single.port, '/api/events');
  sse(t, central.port, `/api/p/${id}/events`);

  // The same card from the board and from the run detail, while the poller records busy and then ok.
  const same = (port, prefix, want) => eventually(async () => {
    const [board, detail] = await Promise.all([get(port, `${prefix}/board`), get(port, `${prefix}/runs/r1`)]);
    const card = board.body.cards.find((c) => c.id === 'r1');
    // A refresh finishing between the two reads changes `at`; look again in that case.
    return card.cost_refresh?.state === want && isDeepStrictEqual(detail.body.board.card, card) ? card : null;
  }, 8000, `${want} on both cards, equal`);
  assert.match((await same(single.port, '/api', 'busy')).cost_refresh.error, /is busy/);
  await same(single.port, '/api', 'ok');
  await same(central.port, `/api/p/${id}`, 'ok');
});
