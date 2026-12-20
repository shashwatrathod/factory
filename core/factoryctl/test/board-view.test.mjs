import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBoard, renderNeeds, paint, decide, shouldHoldRender, createRefetcher, createController, draftKey, duration } from '../dashboard/board.js';

const DASH = fileURLToPath(new URL('../dashboard', import.meta.url));
const NOW = '2026-12-15T12:00:00.000Z';
const CENTRAL = '/api/p/app-one-1a2b3c';

const col = (id, label, role, model, count, extra = {}) => ({ id, label, stages: [id], role, model, kind: 'agent', count, dimmed: false, ...extra });
const idle = { result: 'pending', raw: null };
const set = (round, gate = idle, verifier = idle, critic = idle) => ({ slice: 1, round, gate, verifier, critic });
const card = (over = {}) => ({
  id: 'r1', title: 'Fix it', issue: null, column: 'implement', stage: 'implement', status: 'running', slice: 1, slices: 1, round: 1, revision: null,
  state: 'active', live: { text: null, running: 0, total: 0, stale: 0, mode: 'agents' }, chips: [set(1)], started: '2026-12-15T11:00:00.000Z', ended: null,
  needs: null, cost: null, cost_refresh: null, status_line: null, ...over,
});
const columns = () => [
  col('architect', 'Architect', 'architect + 3 proposers', 'opus', 1),
  col('implement', 'Implement', 'implementer', 'sonnet', 2),
  col('critique', 'Critique', 'critic', null, 0, { dimmed: true }),
  col('pr', 'PR review', 'you (GitHub)', null, 1, { kind: 'human' }),
  col('done', 'Done', '', null, 0, { kind: 'done' }),
];
const board = (over = {}) => ({
  repo: 'demo', error: null, server_now: NOW, review_queue_max: 3, columns: columns(), cards: [], unreadable: [], hidden_done: 0,
  ledger: { runs: 0, usd: 0 }, poller: { state: 'idle', last_tick: null, current: null }, ...over,
});

// A fake clock: timers run when the test advances time. flush() lets promise callbacks settle.
function clock() {
  const c = { t: 0, timers: [], seq: 0 };
  c.now = () => c.t;
  c.setTimeout = (fn, ms) => { const id = ++c.seq; c.timers.push({ id, at: c.t + ms, fn }); return id; };
  c.clearTimeout = (id) => { c.timers = c.timers.filter((x) => x.id !== id); };
  c.advance = async (ms) => {
    const end = c.t + ms;
    for (;;) {
      const next = c.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      c.timers = c.timers.filter((x) => x !== next);
      c.t = next.at;
      next.fn();
      await flush();
    }
    c.t = end;
    await flush();
  };
  return c;
}
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };

test('board B-22 renderBoard content', () => {
  const b = board({
    hidden_done: 3,
    cards: [
      card({
        id: 'a', issue: 12, title: 'Redesign the dashboard', round: 2, revision: 1, state: 'waiting', status: 'awaiting_human', column: 'architect', stage: 'architect',
        chips: [set(1, { result: 'REJECT', raw: 'RED' }), set(2, { result: 'PASS', raw: 'GREEN' }, { result: 'REJECT', raw: 'REJECT' }, { result: 'skipped', raw: null })],
        live: { text: '3 proposers, 1 running', running: 1, total: 3, stale: 0, mode: 'agents' },
        status_line: { text: 'Recommend a new board page', from: 'arch/ARCHITECTURE.md' },
        cost: { usd: 0.1234, coverage: 'partial', as_of: '2026-11-03', generated: NOW, estimate: true },
        cost_refresh: { state: 'timeout', at: NOW, error: 'killed after 30000 ms' },
        needs: { kind: 'gate', gate: 'architect', artifact: 'arch/ARCHITECTURE.md' },
      }),
      card({ id: 'b', title: 'Second run', status: 'awaiting_human', state: 'waiting', needs: { kind: 'gate', gate: 'spec', artifact: null }, cost: { usd: 2, coverage: 'full', as_of: 'x', generated: NOW, estimate: true } }),
      card({ id: 'c', title: 'Add price check', status: 'blocked', state: 'blocked', column: 'pr', needs: { kind: 'blocked', reason: 'gate_misconfigured: test' } }),
      card({ id: 'd', title: 'Fix rounding', status: 'pr_open', state: 'pr', column: 'pr', needs: { kind: 'pr', url: 'https://github.com/o/r/pull/1', command: null } }),
      card({ id: 'e', title: 'Plain run' }),
    ],
  });
  const html = renderBoard(b, { apiBase: '/api', token: 'tok' });

  // Column headers: label, role, model (an em dash when null), count, dimmed class.
  assert.match(html, /<section class="col"[^>]*data-col="architect"[^>]*>\s*<h3>Architect <span class="count">1<\/span><small>architect \+ 3 proposers · opus<\/small>/);
  assert.match(html, /<section class="col dimmed"[^>]*data-col="critique"[^>]*>\s*<h3>Critique <span class="count">0<\/span><small>critic · —<\/small>/);
  assert.match(html, /you \(GitHub\) · —/);

  // Card content.
  assert.ok(html.includes('#12'), 'issue');
  assert.ok(html.includes('Redesign the dashboard'));
  assert.equal((html.match(/round 2/g) || []).length, 1, 'round 2 shown once, only above 1');
  assert.ok(!html.includes('round 1'));
  assert.ok(html.includes('revision 1'));
  for (const text of ['gate PASS', 'verifier REJECT', 'critic skipped', 'gate pending', 'verifier pending', 'critic pending']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('gate REJECT'), 'only the current round chips are shown on the card');
  assert.ok(html.includes('3 proposers, 1 running'), 'live line');
  assert.ok(html.includes('Recommend a new board page') && html.includes('arch/ARCHITECTURE.md'), 'status line and its source');
  assert.ok(html.includes('$0.1234 · estimate'));
  assert.match(html, /\$0\.1234 · estimate<\/span>\s*<span class="mark">partial</);
  assert.match(html, /class="mark stale"[^>]*>may be out of date</);
  assert.ok(html.includes('$2.0000 · estimate'));
  assert.equal((html.match(/partial/g) || []).length, 1, 'a full-coverage cost has no partial marker');
  assert.equal((html.match(/may be out of date/g) || []).length, 1);
  assert.match(html, /<article class="card blocked"[^>]*data-run="c"/);
  assert.match(html, /<span class="chip rej">blocked<\/span>/);
  assert.match(html, /<article class="card active"/);
  assert.ok(html.includes('1h 00m'), 'elapsed time from server_now');

  // Needs you strip: one entry per needs, with the controls on gates.
  assert.ok(html.includes('Needs you (4)'));
  assert.equal((html.match(/data-need="/g) || []).length, 4);
  assert.equal((html.match(/data-act="approve"/g) || []).length, 2);
  assert.equal((html.match(/data-act="reject"/g) || []).length, 2);
  assert.ok(html.includes('gate_misconfigured: test'));
  assert.match(html, /href="https:\/\/github\.com\/o\/r\/pull\/1"/);

  // Done and the header.
  assert.ok(html.includes('3 older runs hidden'));
  assert.ok(renderBoard(board({ hidden_done: 1 }), { apiBase: '/api', token: 't' }).includes('1 older run hidden'));
  assert.ok(html.includes('demo'));
  assert.ok(html.includes('review queue 1/3'));
  assert.ok(html.includes('href="index.html?t=tok"') && html.includes('Classic view'));
  assert.ok(!renderBoard(b, { apiBase: CENTRAL, token: 'tok' }).includes('Classic view'));
  assert.ok(!renderBoard(board({ review_queue_max: null }), { apiBase: '/api', token: 't' }).includes('review queue'));

  // An empty board shows a message; an error and unreadable runs show banners.
  assert.ok(renderBoard(board(), { apiBase: '/api', token: 't' }).includes('No runs yet'));
  assert.ok(!html.includes('No runs yet'));
  const sick = renderBoard(board({ error: 'config broke', unreadable: [{ id: 'x1', error: 'bad json' }] }), { apiBase: '/api', token: 't' });
  assert.ok(sick.includes('config broke') && sick.includes('x1') && sick.includes('bad json'));

  assert.equal(duration(38 * 60000 + 12000), '38m 12s');
  assert.equal(duration(64 * 60000), '1h 04m');
  assert.equal(duration(9000), '9s');
});

test('board B-22 an unknown cost is not shown as zero', () => {
  const ctx = { apiBase: '/api', token: 't' };
  const one = (cost, cost_refresh = null) => renderBoard(board({ cards: [card({ cost, cost_refresh })] }), ctx);
  const unknown = one({ usd: null, coverage: 'partial', as_of: 'x', generated: NOW, estimate: true }, { state: 'failed', at: NOW, error: '<b>x</b>' });
  assert.ok(!unknown.includes('$0.0000'), 'null usd is not $0.0000');
  assert.match(unknown, /cost unknown · estimate<\/span>\s*<span class="mark">partial</);
  assert.ok(unknown.includes('may be out of date'));
  assert.ok(!unknown.includes('<b>x</b>'));
  for (const usd of [undefined, 'n/a']) assert.ok(!one({ usd, coverage: 'full' }).includes('$0.0000'), String(usd));
  assert.ok(one({ usd: 0, coverage: 'full' }).includes('$0.0000 · estimate'), 'a real zero stays $0.0000');
  assert.ok(!one({ usd: 0, coverage: 'full' }).includes('cost unknown'));
});

test('board B-22 the page shell loads the module on apiBase', () => {
  const html = fs.readFileSync(path.join(DASH, 'board.html'), 'utf8');
  assert.ok(html.includes('<script src="board.js" type="module"></script>'));
  assert.ok(html.includes('href="board.css"'));
  assert.ok(html.includes('name="viewport"'));
  for (const id of ['head', 'banner', 'error', 'needs', 'cols', 'live']) assert.ok(html.includes(`id="${id}"`), id);
  const css = fs.readFileSync(path.join(DASH, 'board.css'), 'utf8');
  assert.match(css, /@media \(max-width: 640px\)/);
});

test('board B-23 board escapes inserted text', () => {
  const bad = '<img src=x onerror=alert(1)>"><script>\'&';
  const b = board({
    repo: bad, error: bad, unreadable: [{ id: 'u1', error: bad }],
    columns: [col('implement', bad, bad, bad, 1)],
    cards: [
      card({
        id: bad, title: bad, issue: bad, stage: bad, live: { text: bad }, status_line: { text: bad, from: bad },
        cost: { usd: 1, coverage: 'partial' }, cost_refresh: { state: 'failed', at: NOW, error: bad },
        needs: { kind: 'gate', gate: bad, artifact: bad },
      }),
      card({ id: 'p', status: 'pr_open', state: 'pr', needs: { kind: 'pr', url: 'javascript:alert(1)', command: bad } }),
      card({ id: 'q', status: 'blocked', state: 'blocked', needs: { kind: 'blocked', reason: bad } }),
      card({ id: 'k', cost: { error: bad } }),
    ],
  });
  const drafts = { [draftKey('/api', bad, bad)]: bad };
  const html = renderBoard(b, { apiBase: '/api', token: bad, drafts });
  assert.ok(!/<img/i.test(html), 'no raw <img');
  assert.ok(!/<script/i.test(html), 'no raw <script');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;&quot;&gt;&lt;script&gt;&#39;&amp;'), 'shown literally');
  // Every tag is well formed: attribute values are quoted and none was broken out of.
  for (const tag of html.match(/<[^>]*>/g)) {
    assert.match(tag, /^<\/?[a-z0-9]+(?: [\w:-]+(?:="[^"]*")?)*\s*\/?>$/, tag);
  }
  assert.ok(!/href="javascript/i.test(html));
  assert.ok(html.includes('javascript:alert(1)'), 'the url is shown as text');
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  for (const h of hrefs) assert.ok(h.startsWith('https://') || h.startsWith('index.html?t='), h);
  assert.ok(!html.includes('target="_blank"'), 'no link was made for the hostile url');
});

test('board B-24 approve and request changes', async () => {
  const calls = [];
  const banners = [];
  let refetches = 0;
  let failWith = null;
  const api = async (url, opts) => {
    calls.push({ url, opts });
    if (failWith) throw new Error(failWith);
    return { gate: {}, resumed: false };
  };
  const go = (decision, drafts, apiBase = '/api') => decide({ apiBase, run: 'r1', gate: 'g', decision, drafts, api, banner: (m) => banners.push(m), refetch: () => { refetches++; } });

  // A blank or whitespace comment sends nothing.
  for (const text of [undefined, '', '   \n']) {
    const drafts = text === undefined ? {} : { 'r1/g': text };
    assert.equal(await go('reject', drafts), false);
  }
  assert.equal(calls.length, 0);
  assert.equal(banners.at(-1), 'Write a comment saying what to change, then press Request changes.');
  assert.equal(refetches, 0);

  // With a comment: POST, draft cleared, refetch asked, banner cleared.
  const drafts = { 'r1/g': 'fix X', 'r2/g': 'keep me' };
  assert.equal(await go('reject', drafts), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/gates/r1/g');
  assert.equal(calls[0].opts.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].opts.body), { decision: 'reject', comment: 'fix X' });
  assert.equal(calls[0].opts.headers['content-type'], 'application/json');
  assert.deepEqual(drafts, { 'r2/g': 'keep me' });
  assert.equal(refetches, 1);
  assert.equal(banners.at(-1), '');

  // Approve sends the comment as well, and works without one.
  const d2 = { 'r1/g': 'ship it' };
  await go('approve', d2);
  assert.deepEqual(JSON.parse(calls[1].opts.body), { decision: 'approve', comment: 'ship it' });
  await go('approve', {});
  assert.deepEqual(JSON.parse(calls[2].opts.body), { decision: 'approve', comment: '' });

  // The server's 400 (or any error) is shown and the draft is kept.
  failWith = 'comment required';
  const kept = { 'r1/g': 'still here' };
  const before = refetches;
  assert.equal(await go('reject', kept), false);
  assert.equal(banners.at(-1), 'comment required');
  assert.deepEqual(kept, { 'r1/g': 'still here' });
  assert.equal(refetches, before);

  // Central mode builds the URL from apiBase and keys the draft by project.
  failWith = null;
  const central = { [`app-one-1a2b3c/r1/g`]: 'c', 'r1/g': 'single' };
  await go('reject', central, CENTRAL);
  assert.equal(calls.at(-1).url, `${CENTRAL}/gates/r1/g`);
  assert.deepEqual(central, { 'r1/g': 'single' });
  assert.equal(draftKey('/api', 'r1', 'g'), 'r1/g');
  assert.equal(draftKey(CENTRAL, 'r1', 'g'), 'app-one-1a2b3c/r1/g');
});

test('board B-25 draft survives re-render', () => {
  assert.equal(shouldHoldRender('TEXTAREA'), true);
  assert.equal(shouldHoldRender('textarea'), true);
  for (const tag of ['BODY', 'BUTTON', 'DIV', '', undefined]) assert.equal(shouldHoldRender(tag), false, String(tag));

  const b = board({ cards: [card({ id: 'r1', status: 'awaiting_human', state: 'waiting', needs: { kind: 'gate', gate: 'g', artifact: null } })] });
  const drafts = { 'r1/g': 'my <b>draft</b>', 'r2/g': 'other run', 'r1/h': 'other gate', 'app-one-1a2b3c/r1/g': 'central draft' };
  const single = renderNeeds(b, { apiBase: '/api', drafts });
  assert.match(single, /<textarea[^>]*>my &lt;b&gt;draft&lt;\/b&gt;<\/textarea>/);
  for (const text of ['other run', 'other gate', 'central draft']) assert.ok(!single.includes(text), text);
  const central = renderNeeds(b, { apiBase: CENTRAL, drafts });
  assert.match(central, /<textarea[^>]*>central draft<\/textarea>/);
  assert.ok(!central.includes('my &lt;b&gt;'));
  assert.ok(central.includes('data-key="app-one-1a2b3c/r1/g"'));

  // paint: a focused textarea leaves the strip alone; otherwise it is redrawn from the draft.
  const regions = () => ({ head: {}, banner: {}, needs: { innerHTML: 'typing…' }, cols: {} });
  const held = regions();
  paint(b, { apiBase: '/api', drafts }, held, 'TEXTAREA');
  assert.equal(held.needs.innerHTML, 'typing…');
  assert.ok(held.cols.innerHTML.includes('data-run="r1"'), 'the columns are still redrawn');
  assert.ok(held.head.innerHTML.includes('demo'));
  const free = regions();
  paint(b, { apiBase: '/api', drafts }, free, 'BODY');
  assert.ok(free.needs.innerHTML.includes('my &lt;b&gt;draft'));
  assert.equal(free.banner.innerHTML, '');
});

test('board B-26 refetch coalescing', async () => {
  const c = clock();
  const log = [];
  const errors = [];
  let fail = false;
  const r = createRefetcher({
    apiBase: '/api', now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout,
    fetchBoard: async () => { log.push(['board', c.t]); if (fail) throw new Error('boom'); },
    fetchRun: async (id) => { log.push(['run', c.t, id]); },
    onError: (e) => errors.push(e.message),
  });
  r.watch('run-9');

  // A burst: the first message fetches at once, the rest give one trailing fetch at last + 1000.
  r.changed('changed');
  await flush();
  await c.advance(100);
  r.cost('{"runs":["run-9"]}');
  await c.advance(100);
  r.changed('changed');
  await c.advance(0);
  assert.deepEqual(log, [['board', 0], ['run', 0, 'run-9']], 'one fetch inside the burst, plus the open run');
  await c.advance(799);
  assert.equal(log.length, 2, 'nothing before last + 1000');
  await c.advance(1);
  assert.deepEqual(log.slice(2), [['board', 1000], ['run', 1000, 'run-9']]);
  await c.advance(4000);
  assert.equal(log.length, 4, 'no timer is left over');

  // 5 s later a message fetches at once.
  c.t = 5200;
  r.changed('changed');
  await flush();
  assert.deepEqual(log.slice(4), [['board', 5200], ['run', 5200, 'run-9']]);

  // Two fetches are never closer than 1000 ms, however messages arrive.
  for (let i = 0; i < 30; i++) { r.cost('{}'); await c.advance(137); }
  await c.advance(2000);
  const times = log.filter((x) => x[0] === 'board').map((x) => x[1]);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 1000, `${times[i - 1]} -> ${times[i]}`);

  // No open run: no run fetch. A failed fetch shows the error and later fetches still happen.
  r.watch(null);
  fail = true;
  const n = log.length;
  await c.advance(1000);
  r.changed('changed');
  await flush();
  assert.equal(log.length, n + 1);
  assert.equal(log.at(-1)[0], 'board');
  assert.deepEqual(errors, ['boom']);
  fail = false;
  await c.advance(1000);
  r.changed('changed');
  await flush();
  assert.equal(log.length, n + 2, 'still fetching after a failure');

  // A project page ignores other projects' messages; single-project messages and its own pass.
  const d = clock();
  let fetched = 0;
  const p = createRefetcher({ apiBase: CENTRAL, now: d.now, setTimeout: d.setTimeout, clearTimeout: d.clearTimeout, fetchBoard: async () => { fetched++; }, fetchRun: async () => {} });
  p.changed('changed:other-aaaaaa');
  p.cost('{"project":"other-aaaaaa","runs":["x"]}');
  await flush();
  assert.equal(fetched, 0);
  p.changed('changed:app-one-1a2b3c');
  await flush();
  assert.equal(fetched, 1);
  await d.advance(1000);
  p.cost('{"project":"app-one-1a2b3c","runs":["x"]}');
  await flush();
  assert.equal(fetched, 2);
});

test('board B-50 apiBase everywhere, stopped controller', async () => {
  for (const base of [CENTRAL, '/api']) {
    const c = clock();
    const seen = [];
    const fetchFn = async (url, init = {}) => {
      seen.push({ url, token: init.headers?.['x-factory-token'] ?? new URL(url, 'http://x').searchParams.get('t') });
      const body = url.endsWith('/board') ? board({ cards: [card()] }) : { gate: {}, resumed: false };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const sources = [];
    class FakeSource {
      constructor(url) { this.url = url; this.listeners = {}; this.closed = false; sources.push(this); }
      addEventListener(name, fn) { this.listeners[name] = fn; }
      close() { this.closed = true; }
    }
    const events = { painted: 0, errors: [], live: [], closed: 0 };
    const view = {
      board: () => { events.painted++; }, error: (m) => events.errors.push(m), live: (t) => events.live.push(t), closeDrawer: () => { events.closed++; },
    };
    const drafts = {};
    const ctl = createController({ apiBase: base, token: 'tok', fetchFn, EventSourceCtor: FakeSource, view, drafts, now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
    ctl.start();
    await flush();
    drafts[draftKey(base, 'r1', 'g')] = 'note';
    assert.equal(await ctl.decide('r1', 'g', 'approve'), true);
    await c.advance(1000);
    ctl.openRun('r1');
    await c.advance(1000);

    assert.equal(sources.length, 1);
    assert.equal(sources[0].url, `${base}/events?t=tok`);
    assert.ok(seen.length >= 3, 'board, decision and run were requested');
    for (const s of seen) {
      assert.ok(s.url.startsWith(`${base}/`), s.url);
      assert.equal(s.token, 'tok', s.url);
    }
    assert.ok(seen.some((s) => s.url === `${base}/board`));
    assert.ok(seen.some((s) => s.url === `${base}/gates/r1/g`));
    assert.ok(seen.some((s) => s.url === `${base}/runs/r1`));
    assert.equal(drafts[draftKey(base, 'r1', 'g')], undefined, 'the decision removed its draft');
    if (base === '/api') continue;

    // After stop(): a late stream message and a pending timer do nothing.
    sources[0].onmessage({ data: 'changed' });
    await flush();
    assert.ok(c.timers.length > 0, 'a trailing fetch is pending');
    const [fetches, painted] = [seen.length, events.painted];
    drafts[draftKey(base, 'r2', 'h')] = 'other draft';
    ctl.stop();
    assert.equal(sources[0].closed, true);
    assert.equal(events.closed, 1, 'the open drawer is closed');
    sources[0].onmessage({ data: 'changed' });
    sources[0].listeners.cost({ data: '{"runs":["r1"]}' });
    sources[0].onerror();
    sources[0].onopen();
    await c.advance(10000);
    assert.equal(seen.length, fetches, 'no request after stop');
    assert.equal(events.painted, painted, 'no render after stop');
    assert.equal(c.timers.length, 0);
    assert.deepEqual(Object.keys(drafts), [draftKey(base, 'r2', 'h')], 'drafts keep their project-qualified key');
    assert.equal(draftKey(base, 'r2', 'h'), 'app-one-1a2b3c/r2/h');
    assert.equal(await ctl.decide('r2', 'h', 'approve'), false, 'a stopped controller posts nothing');
    assert.equal(seen.length, fetches);
  }

  // No dashboard module hard-codes an /api/ path.
  for (const name of ['board.js', 'drawer.js', 'economics.js', 'projects.js']) {
    const file = path.join(DASH, name);
    if (!fs.existsSync(file)) continue;
    const literal = /(["'`])\/?api\//.exec(fs.readFileSync(file, 'utf8'));
    assert.equal(literal, null, `${name} has a literal starting with /api/ or api/`);
  }
});

test('board B-50 a decision still in flight when the controller stops writes nothing', async () => {
  for (const outcome of ['resolve', 'reject']) {
    const c = clock();
    let release;
    const held = new Promise((r) => { release = r; });
    const urls = [];
    const fetchFn = async (url, init = {}) => {
      urls.push(url);
      if (init.method === 'POST') return held;
      return new Response(JSON.stringify(board({ cards: [card()] })), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    class FakeSource { constructor() { this.listeners = {}; } addEventListener() {} close() {} }
    const log = { error: [], painted: 0 };
    const view = { board: () => { log.painted++; }, error: (m) => log.error.push(m), live() {}, closeDrawer() {} };
    const drafts = { [draftKey(CENTRAL, 'r1', 'g')]: 'note' };
    const ctl = createController({ apiBase: CENTRAL, token: 'tok', fetchFn, EventSourceCtor: FakeSource, view, drafts, now: c.now, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout });
    ctl.start();
    await flush();
    const [errors, painted, requests] = [log.error.length, log.painted, urls.length];

    const pending = ctl.decide('r1', 'g', 'approve');
    await flush();
    assert.equal(urls.length, requests + 1, 'the POST is in flight');
    ctl.stop();
    held.catch(() => {});
    release(outcome === 'resolve'
      ? new Response('{"gate":{}}', { status: 200, headers: { 'content-type': 'application/json' } })
      : new Response('{"error":"comment required"}', { status: 400, headers: { 'content-type': 'application/json' } }));
    assert.equal(await pending, false, outcome);
    await c.advance(5000);

    assert.equal(log.error.length, errors, `${outcome}: nothing written to the banner`);
    assert.equal(log.painted, painted, `${outcome}: nothing drawn`);
    assert.equal(urls.length, requests + 1, `${outcome}: no refetch`);
    assert.equal(c.timers.length, 0);
    assert.deepEqual(Object.keys(drafts), [draftKey(CENTRAL, 'r1', 'g')], `${outcome}: the draft is left alone`);
  }
});
