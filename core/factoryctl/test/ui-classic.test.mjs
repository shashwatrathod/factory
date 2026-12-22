import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../lib/dashboard.mjs';
import { buildCard } from '../dashboard/board-model.js';
import { renderBoard } from '../dashboard/board.js';
import { renderDrawer, createDrawer, newUi } from '../dashboard/drawer.js';
import { setup, tmp } from './cost-fixtures.mjs';

const DASH = fileURLToPath(new URL('../dashboard/', import.meta.url));
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const REMOVED = ['index.html', 'app.js', 'styles.css'];
const NOW = '2026-12-15T12:00:00.000Z';
const BAD = '<img src=x onerror=alert(1)>"><script>\'&';
const TAG = /^<\/?[a-z0-9]+(?: [\w:-]+(?:="[^"]*")?)*\s*\/?>$/;
const wellFormed = (html) => { for (const tag of html.match(/<[^>]*>/g)) assert.match(tag, TAG, tag); };
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

/** Single-project and central servers over one fixture. */
async function servers(t) {
  const { root } = setup(t);
  const saved = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = tmp(t, 'home-');
  t.after(() => { if (saved === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = saved; });
  const out = {};
  for (const [mode, args] of [['single', [root, 'tok']], ['central', [null, 'tok', { central: true }]]]) {
    const { server } = createServer(...args);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    t.after(() => { server.closeAllConnections(); server.close(); });
    out[mode] = `http://127.0.0.1:${server.address().port}`;
  }
  return out;
}

const col = (id, label, kind = 'agent') => ({ id, label, stages: [id], role: '', model: null, kind, count: 0, dimmed: false });
const card = (over = {}) => ({
  id: 'r1', title: 'Fix it', issue: null, column: 'implement', stage: 'implement', status: 'running', slice: 1, slices: 1, round: 1, revision: null,
  state: 'active', live: { text: null }, chips: [], started: '2026-12-15T11:00:00.000Z', ended: null, needs: null, cost: null, cost_refresh: null, status_line: null, ...over,
});
const board = (over = {}) => ({
  repo: 'demo', error: null, server_now: NOW, review_queue_max: 3, columns: [col('implement', 'Implement'), col('done', 'Done', 'done')],
  cards: [], unreadable: [], hidden_done: 0, ...over,
});
const detail = (over = {}) => ({
  id: 'r1', task: 'Fix it', status: 'running', branch: 'factory/r1', slice: 1, slices: 1, stages: [], gates: [], verdicts: [], history: [], events: [], artifacts: [], cost: null,
  board: { card: card(), rounds: [], agents: [], economics: {} }, ...over,
});

test('ui B-01 classic page gone', async (t) => {
  const bases = await servers(t);
  for (const [mode, base] of Object.entries(bases)) {
    for (const name of REMOVED) {
      const res = await fetch(`${base}/${name}`);
      assert.equal(res.status, 404, `${mode} /${name}`);
      assert.deepEqual(await res.json(), { error: 'not found' }, `${mode} /${name}`);
    }
  }
  for (const dir of ['core/factoryctl/dashboard', 'dist/claude/dashboard', 'dist/antigravity/dashboard']) {
    for (const name of REMOVED) assert.ok(!fs.existsSync(path.join(REPO, dir, name)), `${dir}/${name}`);
  }
  const html = renderBoard(board({ cards: [card({ status: 'pr_open', state: 'pr', needs: { kind: 'pr', url: 'https://github.com/o/r/pull/1', command: null } })] }), { apiBase: '/api', token: 'tok' });
  assert.ok(!/classic view/i.test(html) && !html.includes('index.html'));
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length, 'the PR link is drawn');
  for (const h of hrefs) assert.ok(h.startsWith('https://') || h.startsWith('#'), h);
});

test('ui B-02 markdown served in both modes', async (t) => {
  const bases = await servers(t);
  const want = fs.readFileSync(path.join(DASH, 'markdown.js'), 'utf8');
  for (const [mode, base] of Object.entries(bases)) {
    const res = await fetch(`${base}/markdown.js`);
    assert.equal(res.status, 200, mode);
    assert.equal(res.headers.get('content-type'), 'text/javascript; charset=utf-8', mode);
    assert.equal(await res.text(), want, mode);
  }
});

// ---- a whole page over a fake document: what the wiring in board.js does with a click -------------

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Boots board.js in single-project mode. `routes(url)` answers every request but the project list. */
async function page(t, tag, routes) {
  const els = {};
  const made = [];
  const make = (id) => {
    const on = {};
    return {
      id, on, innerHTML: '', textContent: '', hidden: false, className: '', dataset: {}, value: '', scrollTop: 0,
      addEventListener: (name, fn) => { (on[name] ||= []).push(fn); }, removeEventListener() {}, setAttribute() {}, append() {}, remove() {}, focus() {},
    };
  };
  const urls = [];
  let stream = null;
  const saved = {};
  const put = (name, value) => { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  put('document', { getElementById: (id) => (els[id] ??= make(id)), createElement: () => { const el = make('new'); made.push(el); return el; }, body: { append() {} }, querySelectorAll: () => [], activeElement: null });
  put('location', { search: '?t=tok', hash: '' });
  put('window', { addEventListener() {} });
  put('EventSource', class { constructor() { stream = this; } addEventListener() {} close() {} });
  put('setInterval', () => 0);
  put('clearInterval', () => {});
  put('fetch', async (url) => {
    if (url === '/api/projects') return json({ mode: 'single', projects: [{ id: 'demo-0a1b2c', name: 'demo' }] });
    urls.push(url);
    return routes(url);
  });
  t.after(() => { for (const [name, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, name, d); else delete globalThis[name]; } });
  await import(`../dashboard/board.js?${tag}`);
  await flush();
  /** Clicks a node inside `el`: `selector` is the one it answers `closest()` for. */
  const click = async (el, selector, dataset = {}) => {
    const node = { dataset };
    const target = { dataset, matches: () => false, closest: (s) => (s.split(',').includes(selector) ? node : null) };
    for (const fn of el.on.click || []) fn({ target });
    await flush();
  };
  return { els, urls, click, drawer: () => made[0], live: async () => { stream.onmessage({ data: 'changed' }); await new Promise((r) => setTimeout(r, 1100)); await flush(); } };
}

const oldRun = (id, created, over = {}) => ({ id, task: `task ${id}`, issue: null, status: 'done', created, cost: null, ...over });

test('ui B-03 older runs on request', async (t) => {
  const runs = [
    oldRun('shown', '2026-12-09T00:00:00.000Z'),
    oldRun('old-a', '2026-11-01T00:00:00.000Z', { issue: 4, cost: { usd: 1.5, coverage: 'full' } }),
    oldRun('old-b', '2026-11-02T00:00:00.000Z', { task: `${BAD}\nsecond line`, cost: { usd: 2, coverage: 'partial' } }),
    oldRun('open', '2026-11-03T00:00:00.000Z', { status: 'blocked' }),
    oldRun('old-c', '2026-10-01T00:00:00.000Z', { task: 'x'.repeat(70) }),
  ];
  const p = await page(t, 'older', (url) => {
    if (url === '/api/board') return json(board({ hidden_done: 3, cards: [card({ id: 'shown', title: 'On the board', column: 'done', status: 'done', state: 'done' })] }));
    if (url === '/api/runs') return json({ repo: 'demo', runs });
    if (url === '/api/runs/old-a') return json(detail({ id: 'old-a', task: 'task old-a', status: 'done', board: { card: card({ id: 'old-a', title: 'task old-a' }) } }));
    return json({ error: 'not found' }, 404);
  });
  const cols = p.els.cols;
  assert.ok(cols.innerHTML.includes('3 older runs hidden'));
  assert.match(cols.innerHTML, /<button[^>]*data-older="1"[^>]*>Show<\/button>/);
  assert.ok(!p.urls.includes('/api/runs'), 'nothing is requested before the press');

  await Promise.all([p.click(cols, '[data-older]', { older: '1' }), p.click(cols, '[data-older]', { older: '1' })]);
  assert.equal(p.urls.filter((u) => u === '/api/runs').length, 1, 'requested once');
  const html = cols.innerHTML;
  const order = ['data-run="old-b"', 'data-run="old-a"', 'data-run="old-c"'].map((s) => html.indexOf(s));
  assert.ok(order.every((n) => n > html.indexOf('data-col="done"')) && order[0] < order[1] && order[1] < order[2], `newest first under Done: ${order}`);
  assert.ok(!html.includes('data-run="open"'), 'only done runs');
  assert.equal(html.match(/data-run="shown"/g).length, 1, 'a run with a card is not repeated');
  assert.ok(html.includes('#4') && html.includes('task old-a') && html.includes('$1.5000'));
  assert.ok(html.includes('partial'));
  assert.ok(html.includes(`${'x'.repeat(59)}…`) && !html.includes('x'.repeat(60)));
  assert.ok(!html.includes('second line') && !/<img|<script/i.test(html));
  wellFormed(html);

  await p.live();
  assert.ok(p.urls.filter((u) => u === '/api/board').length > 1, 'the board was redrawn');
  assert.ok(cols.innerHTML.includes('data-run="old-a"'), 'the list survives a live redraw');
  assert.equal(p.urls.filter((u) => u === '/api/runs').length, 1);

  await p.click(cols, 'article.card[data-run]', { run: 'old-a' });
  await p.live(); // the run fetch waits out the one-second gap between refetches
  assert.ok(p.urls.includes('/api/runs/old-a'), 'a row opens its panel');
  assert.equal(p.drawer().hidden, false);
  assert.ok(p.drawer().innerHTML.includes('task old-a'));

  // The card title and the older row never split a surrogate pair.
  const long = `${'a'.repeat(58)}😀😀😀`;
  assert.equal(buildCard({ run: { id: 'u', task: long, status: 'done', stages: [] }, columns: [] }, NOW).title, `${'a'.repeat(58)}😀…`);
});

test('ui B-04 older runs failure', async (t) => {
  let fail = true;
  const p = await page(t, 'older-fail', (url) => {
    if (url === '/api/board') return json(board({ hidden_done: 1 }));
    if (url === '/api/runs') return fail ? json({ error: 'boom <b>' }, 500) : json({ runs: [oldRun('old-a', '2026-11-01T00:00:00.000Z')] });
    return json({});
  });
  const cols = p.els.cols;
  await p.click(cols, '[data-older]', { older: '1' });
  assert.ok(cols.innerHTML.includes('Could not load older runs: boom &lt;b&gt;'));
  assert.match(cols.innerHTML, /<button[^>]*data-older="1"[^>]*>Try again<\/button>/);
  assert.ok(cols.innerHTML.includes('data-col="implement"'), 'the board is intact');
  fail = false;
  await p.click(cols, '[data-older]', { older: '1' });
  assert.equal(p.urls.filter((u) => u === '/api/runs').length, 2);
  assert.ok(cols.innerHTML.includes('data-run="old-a"') && !cols.innerHTML.includes('Could not load'));
});

test('ui B-05 full task, facts, pipeline', () => {
  const task = `Make the dashboard readable ${'and more '.repeat(30)}${BAD}`;
  const stages = [
    { id: 'triage', status: 'ok', iterations: 1 }, { id: 'spec', status: 'gated', iterations: 1 },
    { id: 'implement', status: 'running', iterations: 3 }, { id: 'pr', status: 'pending', iterations: 0 },
  ];
  const d = detail({ task, arch_needed: true, unattended: true, slices: 2, slice: 1, branch: 'factory/abc', stages, board: { card: card({ title: 'Make the dashboard…' }) } });
  const html = renderDrawer(d, newUi());
  wellFormed(html);
  assert.ok(!/<img|<script/i.test(html));
  assert.match(html, /<details class="task"><summary data-task="1">Show full task<\/summary>/);
  assert.ok(html.includes('and more and more') && html.includes('&lt;img src=x'));
  for (const fact of ['factory/abc', 'slice 1/2', 'unattended', 'design discussion needed']) assert.ok(html.includes(fact), fact);
  assert.ok(!html.includes('no design discussion needed'));
  const strip = /<ol class="pipeline"[^>]*>[^]*?<\/ol>/.exec(html)[0];
  const items = strip.match(/<li[^]*?<\/li>/g).map((li) => li.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
  assert.deepEqual(items, ['triage ok', 'spec your approval', 'implement running ×3', 'pr pending']);

  assert.ok(renderDrawer({ ...d, arch_needed: false }, newUi()).includes('no design discussion needed'));
  assert.ok(!renderDrawer({ ...d, arch_needed: undefined }, newUi()).includes('design discussion'));
  assert.ok(renderDrawer(d, newUi({ fullTask: true })).includes('<details class="task" open>'), 'stays open across a redraw');

  // Short but longer than the card title: shown outright. Over 3 lines: folded. Same as the title: not repeated.
  const short = renderDrawer(detail({ task: 'Fix it\nand test it' }), newUi());
  assert.match(short, /<p class="task">Fix it\nand test it<\/p>/);
  assert.ok(renderDrawer(detail({ task: 'a\nb\nc\nd' }), newUi()).includes('Show full task'));
  assert.ok(!renderDrawer(detail(), newUi()).includes('class="task"'));

  // The choice made on the summary is remembered by the controller.
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: async () => '', el });
  dr.open('r1');
  dr.show(d);
  dr.click({ task: '1' });
  dr.show(d);
  assert.ok(el.innerHTML.includes('<details class="task" open>'));
});

test('ui B-06 containers', async (t) => {
  let answer = () => [{ Names: `factory-1 ${BAD}`, Image: 'node:22', Status: 'Up 2 minutes' }];
  const p = await page(t, 'containers', (url) => {
    if (url === '/api/board') return json(board({ cards: [card()] }));
    if (url === '/api/runs/r1') return json(detail());
    if (url === '/api/sandbox') { try { return json(answer()); } catch (e) { return json({ error: e.message }, 500); } }
    return json({});
  });
  const asked = () => p.urls.filter((u) => u === '/api/sandbox').length;
  await p.click(p.els.cols, 'article.card[data-run]', { run: 'r1' });
  await p.live(); // the run fetch waits out the one-second gap between refetches
  const el = p.drawer();
  await p.click(el, '[data-tab]', { tab: 'log' });
  assert.match(el.innerHTML, /<button[^>]*data-containers="1"[^>]*>Containers<\/button>/);
  assert.equal(asked(), 0, 'the Log tab alone asks for nothing');

  await p.click(el, '[data-containers]', { containers: '1' });
  assert.equal(asked(), 1);
  assert.ok(el.innerHTML.includes('factory-1 &lt;img') && el.innerHTML.includes('· node:22 · Up 2 minutes') && !/<img|<script/i.test(el.innerHTML));
  wellFormed(el.innerHTML);
  await p.live();
  assert.equal(asked(), 1, 'a live update never asks');
  assert.ok(el.innerHTML.includes('node:22'));

  answer = () => [];
  await p.click(el, '[data-refresh]', { refresh: '1' });
  assert.equal(asked(), 2);
  assert.ok(el.innerHTML.includes('No containers running, or Docker is not reachable.'));
  answer = () => { throw new Error('boom'); };
  await p.click(el, '[data-refresh]', { refresh: '1' });
  assert.ok(el.innerHTML.includes('Could not list containers: boom'));

  // Opening twice while the request is in flight sends one request; a late answer after close draws nothing.
  const urls = [];
  let release;
  const node = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: (u) => { urls.push(u); return new Promise((r) => { release = r; }); }, el: node });
  dr.open('r1');
  dr.show(detail());
  dr.click({ tab: 'log' });
  for (let i = 0; i < 3; i++) dr.click({ containers: '1' }); // open, close, open
  dr.click({ refresh: '1' });
  assert.deepEqual(urls, ['/api/sandbox']);
  dr.click({ close: '1' });
  release([]);
  await flush();
  assert.equal(node.innerHTML, '');
});

test('ui B-08 docs match', () => {
  const config = read('docs/CONFIG.md');
  assert.match(config, /`dashboard` and `dashboard --all` serve the same page files/);
  assert.match(config, /classic page was removed/);
  for (const file of ['docs/ARCHITECTURE.md', 'docs/LIMITS.md', 'src/skills/dashboard/SKILL.md', 'dist/claude/skills/dashboard/SKILL.md', 'dist/antigravity/skills/factory-dashboard/SKILL.md']) {
    assert.ok(!/classic|plain[- ]text in central|index\.html/i.test(read(file)), file);
  }
  assert.ok(!/plain text when `markdown\.js`/.test(config));
  const records = fs.readdirSync(path.join(REPO, 'docs/factory/decisions')).map((f) => read(`docs/factory/decisions/${f}`));
  assert.ok(records.some((r) => /ADR-0002/.test(r) && /classic page/i.test(r) && /replaces/i.test(r)), 'a record replaces the classic-page part of ADR-0002');
});
