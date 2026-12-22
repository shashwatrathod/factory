import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBoard, renderNeeds, paint, decide, shouldHoldRender, createRefetcher, createController, draftKey, duration } from '../dashboard/board.js';
import { renderDrawer, pickDocs, createDrawer, loadTexts, newUi } from '../dashboard/drawer.js';
import { markdown } from '../dashboard/markdown.js';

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
  for (const text of ['gate PASS', 'verifier REJECT', 'critic skipped']) assert.ok(html.includes(text), text);
  const checks = (...chips) => renderBoard(board({ cards: [card({ chips })] }), { apiBase: '/api', token: 't' });
  const gateOnly = checks(set(1, { result: 'PASS', raw: 'GREEN' }));
  for (const text of ['verifier pending', 'critic pending']) assert.ok(gateOnly.includes(text), text);
  assert.ok(checks(set(1, idle, { result: 'PASS', raw: 'ACCEPT' })).includes('gate pending'), 'gate pending');
  assert.ok(!/(gate|verifier|critic) (pending|PASS|REJECT|skipped)/.test(checks(set(1))), 'no checks before the first result');
  assert.ok(!html.includes('gate REJECT'), 'only the current round chips are shown on the card');
  assert.ok(html.includes('3 proposers, 1 running'), 'live line');
  assert.ok(html.includes('Recommend a new board page') && html.includes('arch/ARCHITECTURE.md'), 'status line and its source');
  assert.ok(html.includes('$0.1234 · estimate'));
  assert.match(html, /title="\$0\.1234 · estimate[^"]*partial[^"]*">~\$0\.12\+<\/span>/);
  assert.match(html, /class="mark stale"[^>]*title="may be out of date[^"]*"[^>]*>old</);
  assert.ok(html.includes('$2.0000 · estimate'));
  assert.equal((html.match(/partial/g) || []).length, 1, 'a full-coverage cost has no partial marker');
  assert.equal((html.match(/may be out of date/g) || []).length, 1);
  assert.match(html, /<article class="card blocked"[^>]*data-run="c"/);
  assert.match(html, /Stopped: gate_misconfigured: test/);
  assert.match(html, /aria-label="Stopped"/);
  assert.match(html, /<article class="card active"/);
  assert.ok(html.includes('1h 00m'), 'elapsed time from server_now');

  // Needs you strip: one entry per needs, with the controls on gates.
  assert.ok(html.includes('Needs you (4)'));
  assert.equal((html.match(/data-need="/g) || []).length, 4);
  assert.ok(!html.includes('data-act="approve"') && !html.includes('data-act="reject"') && !html.includes('<textarea'));
  const run = (id) => renderDrawer({ id, board: { card: b.cards.find((c) => c.id === id) } }, newUi());
  assert.equal((run('b').match(/data-act="approve"/g) || []).length, 1);
  assert.equal((run('b').match(/data-act="reject"/g) || []).length, 1);
  assert.ok(html.includes('gate_misconfigured: test'));
  assert.match(run('d'), /href="https:\/\/github\.com\/o\/r\/pull\/1"/);

  // Done and the header.
  assert.ok(html.includes('3 older runs hidden'));
  assert.ok(renderBoard(board({ hidden_done: 1 }), { apiBase: '/api', token: 't' }).includes('1 older run hidden'));
  assert.ok(html.includes('demo'));
  assert.ok(html.includes('review queue 1/3'));
  assert.ok(!html.includes('index.html') && !html.includes('Classic view'));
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
  assert.match(unknown, /aria-label="cost unknown" title="cost unknown">\$–<\/span>/);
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
  for (const h of hrefs) assert.ok(h.startsWith('https://'), h);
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
  const panel = (apiBase) => renderDrawer({ id: 'r1', board: { card: b.cards[0] } }, newUi({ drafts, draftKey: (r, g) => draftKey(apiBase, r, g) }));
  const single = panel('/api');
  assert.match(single, /<textarea[^>]*>my &lt;b&gt;draft&lt;\/b&gt;<\/textarea>/);
  for (const text of ['other run', 'other gate', 'central draft']) assert.ok(!single.includes(text), text);
  const central = panel(CENTRAL);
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
  assert.ok(free.needs.innerHTML.includes('data-need="r1"'));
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

// ---- slice 5: the drawer and the Documents tab ----------------------------------------------------------

const BAD = '<img src=x onerror=alert(1)>"><script>\'&';
const SHOWN = '&lt;img src=x onerror=alert(1)&gt;&quot;&gt;&lt;script&gt;&#39;&amp;';
const agent = (over = {}) => ({
  agent_id: 'a1', agent: 'factory-implementer', role: 'implementer', stage: 'implement', slice: 1, round: 1, state: 'running',
  started: '2026-12-15T11:00:00.000Z', ended: null, last_seen: '2026-12-15T11:59:00.000Z', ms: 125000, status: 'Edit lib/x.mjs', usd: 0.5, model_seen: 'claude-sonnet-5-5', ...over,
});
const econ = (over = {}) => ({
  by_stage: { triage: 0.09, implement: 0, architect: null }, by_model: { 'claude-sonnet-5-5': { usd: 1.5, tokens: { input: 1000, output: 500, cache_read: 2000000, cache_write_5m: 0, cache_write_1h: 0 } }, 'claude-x': { usd: null, tokens: {} } },
  working_ms: 31 * 60000, waiting_ms: 4 * 60000, waits: [], cache_hit_rate: 0.88, coverage: 'partial', as_of: '2026-11-03', label: 'Estimate from API list prices as of 2026-11-03', ...over,
});
const detail = (over = {}, parts = {}) => ({
  id: 'r1', task: 'Fix it', status: 'running', branch: 'factory/r1', slice: 1, slices: 1, stages: [], gates: [], verdicts: [], history: [], events: [], artifacts: [], cost: null,
  board: { card: card(), rounds: [set(1)], agents: [agent()], economics: econ(), ...parts }, ...over,
});
const TAG = /^<\/?[a-z0-9]+(?: [\w:-]+(?:="[^"]*")?)*\s*\/?>$/;
const wellFormed = (html) => { for (const tag of html.match(/<[^>]*>/g)) assert.match(tag, TAG, tag); };
const fakeEl = () => ({ innerHTML: '', scrollTop: 0, hidden: true, focus() {} });
const jsonRes = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

test('board B-27 drawer tabs, live re-render, escaping', async () => {
  const cols = columns();
  const now = Date.parse(NOW);
  const d = detail({
    gates: [{ name: 'spec', status: 'approved', by: 'alice', comment: 'ok', requested: '2026-12-15T10:00:00.000Z', decided: '2026-12-15T10:05:00.000Z', artifact: 'spec/SPEC.md' }],
    verdicts: [{ ts: '2026-12-15T10:30:00.000Z', stage: 'verify', status: 'RED', line: 'GATE full RED test failed' }],
    history: [{ ts: '2026-12-15T10:31:00.000Z', type: 'verdict', stage: 'verify', data: { verdict: 'REJECT', findings: '- B-04 has no test', slice: 1 } }],
    revert_check: { result: 'ok', detail: 'passes' },
  }, {
    card: card({ title: 'Fix it', issue: 7 }),
    rounds: [set(1, { result: 'PASS', raw: 'GREEN' }, { result: 'REJECT', raw: 'REJECT' }), set(2)],
    agents: [
      agent(),
      agent({ agent_id: 'a2', role: 'proposer', agent: 'factory-proposer', stage: 'architect', state: 'stale', last_seen: '2026-12-15T11:46:00.000Z', model_seen: 'claude-sonnet-5-5', usd: null, status: null, ms: 0 }),
      agent({ agent_id: 'a3', state: 'done', model_seen: 'claude-haiku-5-5', usd: 0, ended: NOW, ms: 5000 }),
    ],
  });

  const ui = newUi({ columns: cols, now });
  const html = renderDrawer(d, ui);
  wellFormed(html);

  // Five tabs, in order.
  const at = ['agents', 'documents', 'gates', 'cost', 'log'].map((t) => html.indexOf(`data-tab="${t}"`));
  assert.ok(at.every((n) => n > 0) && [...at].sort((a, b) => a - b).join() === at.join(), `tab order ${at}`);
  for (const label of ['Agents', 'Documents', 'Gates', 'Cost', 'Log']) assert.ok(html.includes(`>${label}</button>`), label);
  assert.ok(html.includes('#7') && html.includes('Fix it'));

  // Agents: role, state chip, status, duration, usd, model seen and the flag.
  assert.ok(html.includes('Implementer') && html.includes('Proposer 1'));
  assert.ok(html.includes('Building') && html.includes('2m 05s') && html.includes('$0.5000') && !html.includes('Edit lib/x.mjs'));
  assert.ok(html.includes('No signal for 14 min'), 'stale chip');
  const row = (id) => new RegExp(`<li class="arow[^"]*" data-agent="${id}"[^>]*>[^]*?</li>`).exec(html)[0];
  assert.ok(!row('a1').includes('differs from configured'), 'the configured model is not flagged');
  assert.ok(row('a2').includes('differs from configured (opus)'), 'sonnet seen on an opus stage');
  assert.ok(row('a3').includes('claude-haiku-5-5') && row('a3').includes('differs from configured (sonnet)'));
  assert.ok(row('a2').includes('unknown') && !row('a2').includes('$0.0000'), 'a null usd is unknown');
  assert.ok(row('a3').includes('$0.0000'), 'a real zero stays');

  // Gates tab.
  const gates = renderDrawer(d, { ...ui, tab: 'gates' });
  for (const t of ['GATE full RED test failed', 'verify: REJECT', 'B-04 has no test', 'Approval "spec": approved by alice', 'REVERT_CHECK: ok', 'gate PASS', 'verifier REJECT', 'critic pending', 'round 2']) assert.ok(gates.includes(t), t);

  // Cost tab: by stage and by model from board.economics, always an estimate with coverage.
  const cost = renderDrawer(d, { ...ui, tab: 'cost' });
  wellFormed(cost);
  assert.ok(/estimate/i.test(cost) && cost.includes('coverage') && cost.includes('partial'));
  assert.ok(cost.includes('Estimate from API list prices as of 2026-11-03'));
  for (const t of ['triage', '$0.0900', 'implement', 'architect', 'claude-sonnet-5-5', '$1.5000', 'claude-x', '31m 00s', '4m 00s', '88%']) assert.ok(cost.includes(t), t);
  assert.match(cost, /architect<\/td>\s*<td>unknown</);
  assert.match(cost, /implement<\/td>\s*<td>\$0\.0000</);
  assert.match(cost, /claude-x<\/td>\s*<td>unknown</);
  const none = renderDrawer(detail({}, { economics: econ({ by_stage: {}, by_model: {}, coverage: null, label: null, cache_hit_rate: null }) }), { ...ui, tab: 'cost' });
  assert.ok(/estimate/i.test(none) && !none.includes('$0.0000') && none.includes('n/a'));

  // Log tab: newest 150 first, and the logs/*.log choices.
  const events = Array.from({ length: 200 }, (_, i) => ({ ts: `2026-12-15T11:${String(i % 60).padStart(2, '0')}:00.000Z`, type: 'ev', stage: 'implement', agent: `e-${i}`, data: { tool: 'Edit' } }));
  const lg = detail({ events, artifacts: ['logs/run.log', 'logs/other.txt', 'arch/ARCHITECTURE.md'] });
  const log = renderDrawer(lg, { ...ui, tab: 'log' });
  assert.ok(log.includes('e-199') && log.includes('e-50') && !log.includes('e-49'), 'the newest 150');
  assert.ok(log.indexOf('e-199') < log.indexOf('e-198'), 'newest first');
  assert.ok(log.includes('data-log="logs/run.log"') && !log.includes('other.txt'));
  const picked = renderDrawer(lg, { ...ui, tab: 'log', log: 'logs/run.log', logText: { file: 'logs/run.log', text: `line one\n${BAD}` } });
  assert.ok(picked.includes('line one') && picked.includes(SHOWN));
  wellFormed(picked);

  // Hostile text is escaped everywhere it appears.
  const evil = detail({
    task: BAD, branch: BAD, id: BAD, events: [{ ts: NOW, type: BAD, stage: BAD, agent: BAD, data: { command: BAD } }],
    gates: [{ name: BAD, status: 'approved', by: BAD, comment: BAD }], verdicts: [{ ts: NOW, stage: BAD, status: 'RED', line: BAD }],
    history: [{ ts: NOW, type: 'verdict', stage: BAD, data: { verdict: BAD, findings: BAD } }],
    cost: { summary: { problems: [BAD], coverage: 'partial' }, by_stage: {}, by_model: {}, coverage: 'partial' },
    revert_check: { result: BAD, detail: BAD },
  }, { card: card({ id: BAD, title: BAD, issue: BAD }), agents: [agent({ agent_id: BAD, role: BAD, stage: BAD, status: BAD, model_seen: BAD })], economics: econ({ by_stage: { [BAD]: 1 }, by_model: { [BAD]: { usd: 1, tokens: {} } }, label: BAD, coverage: BAD }) });
  for (const tab of ['agents', 'documents', 'gates', 'cost', 'log']) {
    const out = renderDrawer(evil, { ...newUi({ columns: cols, now }), tab });
    assert.ok(!/<img/i.test(out) && !/<script/i.test(out), `${tab}: nothing raw`);
    wellFormed(out);
  }
  assert.ok(renderDrawer(evil, { ...newUi({ columns: cols, now }), tab: 'cost' }).includes(SHOWN), 'cost problems and text appear escaped');
  assert.ok(renderDrawer(evil, newUi({ columns: cols, now })).includes(SHOWN), 'agent status appears escaped');
  assert.ok(renderDrawer(evil, { ...newUi({ columns: cols, now }), tab: 'log' }).includes(SHOWN), 'event text appears escaped');

  // A gated run shows the same controls as the Needs-you strip, filled from the draft.
  const gated = detail({ status: 'awaiting_human' }, { card: card({ status: 'awaiting_human', state: 'waiting', needs: { kind: 'gate', gate: 'spec', artifact: 'spec/SPEC.md' } }) });
  const withDraft = renderDrawer(gated, { ...ui, drafts: { 'r1/spec': 'my <b>draft</b>' }, draftKey: (r, g) => `${r}/${g}` });
  assert.equal((withDraft.match(/data-act="approve"/g) || []).length, 1);
  assert.equal((withDraft.match(/data-act="reject"/g) || []).length, 1);
  assert.match(withDraft, /data-run="r1" data-gate="spec"/);
  assert.match(withDraft, /<textarea[^>]*data-key="r1\/spec"[^>]*>my &lt;b&gt;draft&lt;\/b&gt;<\/textarea>/);
  assert.ok(!renderDrawer(d, ui).includes('data-act='), 'no controls without a gate');
  const pr = renderDrawer(detail({}, { card: card({ needs: { kind: 'pr', url: 'javascript:alert(1)', command: 'git diff main...x' } }) }), ui);
  assert.ok(!/href="javascript/i.test(pr) && pr.includes('git diff main...x'));

  // A controller keeps the tab, document and scroll across a refetch and a re-render.
  const el = fakeEl();
  const urls = [];
  const api = async (url) => { urls.push(url); return `# Doc\n${url}`; };
  const dr = createDrawer({ apiBase: CENTRAL, api, el, drafts: {}, now: () => now });
  const withDocs = detail({ artifacts: ['arch/ARCHITECTURE.md', 'spec/SPEC.md'] });
  dr.setColumns(cols);
  dr.open('r1');
  assert.equal(el.hidden, false);
  assert.ok(el.innerHTML.includes('Loading'), 'before the run arrives');
  dr.show(withDocs);
  assert.ok(el.innerHTML.includes('data-tab="agents"'));
  dr.click({ tab: 'documents' });
  dr.click({ files: JSON.stringify(['spec/SPEC.md']) });
  await flush();
  assert.deepEqual(urls, [`${CENTRAL}/runs/r1/artifact?path=arch%2FARCHITECTURE.md`, `${CENTRAL}/runs/r1/artifact?path=spec%2FSPEC.md`]);
  el.scrollTop = 321;
  dr.show(detail({ artifacts: ['arch/ARCHITECTURE.md', 'spec/SPEC.md'], status: 'done' }));
  await flush();
  assert.ok(el.innerHTML.includes('data-tab="documents"') && el.innerHTML.includes('aria-selected="true"'));
  assert.match(el.innerHTML, /class="tab on"[^>]*data-files="\[&quot;spec\/SPEC\.md&quot;\]"/);
  assert.equal(el.scrollTop, 321, 'scroll is kept');
  assert.equal(await dr.show(detail({ id: 'other' })), undefined);
  assert.ok(!el.innerHTML.includes('other'), 'a run that is not the open one is ignored');
  dr.click({ close: '1' });
  assert.equal(el.hidden, true);
  assert.equal(el.innerHTML, '');
});

test('board B-27 a stopped drawer controller writes and requests nothing', async () => {
  const el = fakeEl();
  const urls = [];
  let release;
  const held = new Promise((r) => { release = r; });
  const api = async (url) => { urls.push(url); await held; return 'text'; };
  const dr = createDrawer({ apiBase: CENTRAL, api, el, drafts: {} });
  dr.open('r1');
  dr.show(detail({ artifacts: ['arch/ARCHITECTURE.md'] }));
  dr.click({ tab: 'documents' });
  await flush();
  assert.equal(urls.length, 1, 'the document request is in flight');
  dr.stop();
  const cleared = el.innerHTML;
  release();
  await flush();
  assert.equal(el.innerHTML, cleared, 'the late answer wrote nothing');
  assert.equal(el.hidden, true);
  dr.open('r2');
  dr.show(detail({ id: 'r2' }));
  dr.click({ tab: 'gates' });
  dr.note('late');
  await flush();
  assert.equal(el.innerHTML, cleared);
  assert.equal(urls.length, 1);
});

test('board B-28 document picker rules', async () => {
  const md = ['arch/ARCHITECTURE.md', 'arch/approach-1.md', 'arch/approach-2.md', 'arch/critique-1.md', 'arch/critique-2.md', 'spec/SPEC.md'];
  const base = { id: 'r1', status: 'running', gates: [], artifacts: [...md, 'run.json', 'logs/x.log'] };

  // The default is ARCHITECTURE.md, else the first .md; non-markdown files are not documents.
  assert.deepEqual(pickDocs(base, {}).files, ['arch/ARCHITECTURE.md']);
  assert.deepEqual(pickDocs({ ...base, artifacts: ['spec/SPEC.md', 'arch/z.md', 'x.json'] }, {}).files, ['spec/SPEC.md']);
  assert.deepEqual(pickDocs({ ...base, artifacts: ['x.json'] }, {}).files, []);
  assert.deepEqual(pickDocs(base, {}).list, md);

  // The selection stays while its file exists, and falls back to the default when it does not.
  assert.deepEqual(pickDocs(base, { files: ['spec/SPEC.md'] }).files, ['spec/SPEC.md']);
  assert.deepEqual(pickDocs(base, { files: ['arch/approach-1.md', 'arch/approach-2.md'] }).files, ['arch/approach-1.md', 'arch/approach-2.md']);
  assert.deepEqual(pickDocs({ ...base, artifacts: ['arch/ARCHITECTURE.md', 'a.md'] }, { files: ['spec/SPEC.md'] }).files, ['arch/ARCHITECTURE.md']);

  // Compare buttons only with more than one of a kind.
  assert.deepEqual(pickDocs(base, {}).compare, [
    { label: 'compare approaches', files: ['arch/approach-1.md', 'arch/approach-2.md'] },
    { label: 'compare critiques', files: ['arch/critique-1.md', 'arch/critique-2.md'] },
  ]);
  assert.deepEqual(pickDocs({ ...base, artifacts: ['arch/approach-1.md', 'arch/critique-1.md', 'arch/critique-2.md'] }, {}).compare.map((c) => c.label), ['compare critiques']);

  // A newly pending gate's artifact is chosen once per run/gate/requested key.
  const gated = { ...base, status: 'awaiting_human', gates: [{ name: 'spec', status: 'pending', artifact: 'spec/SPEC.md', requested: 't1' }] };
  const first = pickDocs(gated, { files: ['arch/ARCHITECTURE.md'], gateSeen: null });
  assert.deepEqual(first.files, ['spec/SPEC.md']);
  assert.equal(first.gateSeen, 'r1/spec/t1');
  const later = pickDocs(gated, { files: ['arch/approach-1.md'], gateSeen: first.gateSeen });
  assert.deepEqual(later.files, ['arch/approach-1.md'], 'the operator picked another file, so it stays');
  const again = pickDocs({ ...gated, gates: [{ ...gated.gates[0], requested: 't2' }] }, { files: ['arch/approach-1.md'], gateSeen: first.gateSeen });
  assert.deepEqual(again.files, ['spec/SPEC.md']);
  assert.equal(again.gateSeen, 'r1/spec/t2');
  for (const g of [{ ...gated.gates[0], status: 'approved' }, { ...gated.gates[0], artifact: 'missing.md' }]) assert.deepEqual(pickDocs({ ...gated, gates: [g] }, { files: ['spec/SPEC.md'] }).gateSeen, null);
  assert.deepEqual(pickDocs({ ...gated, status: 'running' }, { files: ['arch/approach-1.md'] }).files, ['arch/approach-1.md'], 'only an awaiting run');

  // The text comes from <apiBase>/runs/:id/artifact?path=, a missing file is a message, and nothing throws.
  for (const apiBase of [CENTRAL, '/api']) {
    const urls = [];
    const api = async (url) => {
      urls.push(url);
      if (url.includes('gone')) throw new Error('not found');
      return '# Title\n\n- item <b>x</b> [ok](https://a.b/c) [no](http://a.b/c)';
    };
    const got = await loadTexts(api, apiBase, 'r 1', ['arch/ARCHITECTURE.md', 'gone.md']);
    assert.deepEqual(urls.sort(), [`${apiBase}/runs/r%201/artifact?path=arch%2FARCHITECTURE.md`, `${apiBase}/runs/r%201/artifact?path=gone.md`].sort());
    assert.deepEqual(got['gone.md'], { error: 'not found' });
    assert.ok(got['arch/ARCHITECTURE.md'].text.startsWith('# Title'));
  }
  const ui = newUi({ markdown, files: ['arch/ARCHITECTURE.md', 'gone.md'], texts: { 'arch/ARCHITECTURE.md': { text: '# Title\n\n- item <b>x</b> [ok](https://a.b/c) [no](http://a.b/c)\n```\n<script>x</script>\n```' }, 'gone.md': { error: 'not found <b>' } } });
  const html = renderDrawer(detail({ artifacts: ['arch/ARCHITECTURE.md', 'gone.md'] }), { ...ui, tab: 'documents' });
  assert.ok(html.includes('<h3>Title</h3>') && html.includes('<li>item &lt;b&gt;x&lt;/b&gt;'), 'rendered by markdown.js');
  assert.ok(html.includes('href="https://a.b/c"') && !html.includes('http://a.b/c'), 'only https links survive');
  assert.ok(html.includes('not found &lt;b&gt;') && !html.includes('<b>'), 'a missing file shows a message');
  assert.ok(!/<script/i.test(html));
  assert.ok(renderDrawer(detail({ artifacts: md }), { ...newUi({ files: ['spec/SPEC.md'] }), tab: 'documents' }).includes('Loading'), 'a document not fetched yet');
  assert.ok(renderDrawer(detail({ artifacts: [] }), { ...newUi(), tab: 'documents' }).includes('No documents yet'));
  assert.ok(renderDrawer(detail({ artifacts: md }), { ...newUi(), tab: 'documents' }).includes('compare approaches'));
});

// ---- slice 5 fix: the board must not depend on the classic files ------------------------------------------

const CLASSIC_FILES = ['markdown.js', 'index.html', 'app.js', 'styles.css'];

/** Every dashboard module reachable from `entry` through static imports (`import ... from 'x'` and `import 'x'`; `import()` is not static). */
function staticGraph(entry) {
  const seen = new Set();
  const edges = [];
  const walk = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const src = fs.readFileSync(path.join(DASH, name), 'utf8');
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)) {
      const target = path.basename(m[1] || m[2]);
      edges.push([name, target]);
      if ((m[1] || m[2]).startsWith('.')) walk(target);
    }
  };
  walk(entry);
  return { modules: [...seen].sort(), edges };
}

test('board B-47 no classic file is reachable from board.js by a static import', () => {
  const { modules, edges } = staticGraph('board.js');
  assert.ok(modules.includes('board.js') && modules.includes('drawer.js'), `the walk found the drawer: ${modules}`);
  for (const [from, to] of edges) assert.ok(!CLASSIC_FILES.includes(to), `${from} statically imports ${to}, which central mode answers with 404`);
  for (const name of CLASSIC_FILES) assert.ok(!modules.includes(name), name);
  // drawer.js asks for markdown.js only with import().
  assert.match(fs.readFileSync(path.join(DASH, 'drawer.js'), 'utf8'), /import\(\s*['"]\.\/markdown\.js['"]\s*\)/);
});

test('board B-28 the markdown renderer is loaded on demand, and a failed load gives escaped plain text', async () => {
  const text = `# Title\n${BAD}\n[no](http://a.b/c)`;
  const files = ['arch/ARCHITECTURE.md'];
  const d = detail({ artifacts: files });
  const ui = (markdown) => ({ ...newUi({ files, texts: { [files[0]]: { text } } }), tab: 'documents', markdown });

  // Loaded: the text goes through the renderer, whatever it is.
  const fancy = renderDrawer(d, ui((t) => `<p class="rendered">${t.length}</p>`));
  assert.ok(fancy.includes('<p class="rendered">'), 'rendered by the loaded renderer');
  assert.ok(!fancy.includes('class="plain"'));
  // Failed (null): escaped, preformatted, nothing raw.
  const plain = renderDrawer(d, ui(null));
  assert.match(plain, /<pre class="plain"># Title\n&lt;img src=x onerror=alert\(1\)&gt;&quot;&gt;&lt;script&gt;&#39;&amp;\n\[no\]\(http:\/\/a\.b\/c\)<\/pre>/);
  assert.ok(!/<img/i.test(plain) && !/<script/i.test(plain));
  wellFormed(plain);
  // Not tried yet: no guess, a loading note.
  assert.ok(renderDrawer(d, ui(undefined)).includes('Loading'));

  // The controller asks for the renderer once and repaints when it arrives; a loader that fails leaves plain text.
  for (const [loader, want] of [[async () => (t) => `<div class="md-ok">${t.length}</div>`, 'md-ok'], [async () => { throw new Error('404'); }, 'class="plain"'], [() => { throw new Error('sync'); }, 'class="plain"']]) {
    const el = fakeEl();
    let asked = 0;
    const dr = createDrawer({ apiBase: CENTRAL, api: async () => text, el, drafts: {}, loadMarkdown: () => { asked++; return loader(); } });
    dr.open('r1');
    dr.show(d);
    dr.click({ tab: 'documents' });
    await flush();
    assert.ok(el.innerHTML.includes(want), want);
    assert.ok(!/<img/i.test(el.innerHTML) && !/<script/i.test(el.innerHTML));
    dr.show(d);
    dr.click({ files: JSON.stringify(files) });
    await flush();
    assert.equal(asked, 1, 'attempted once');
  }
});

// ---- slice 7: agent detail and the Economics view ------------------------------------------------------------

const adetail = (over = {}) => ({
  agent_id: 'a1', agent: 'factory:factory-implementer', stage: 'implement', model_configured: 'sonnet', model_seen: 'claude-opus-5-5', state: 'stale',
  started: '2026-12-15T11:00:00.000Z', ended: null, ms: 30 * 60000,
  asked: { text: `asked ${BAD}`, truncated: true, source: 'transcript' },
  did: { total: 350, items: Array.from({ length: 200 }, (_, i) => ({ ts: '2026-12-15T11:10:00.000Z', tool: i ? 'Read' : BAD, target: i ? `/r/f${i}.mjs` : BAD })) },
  files: { edited: [`/r/${BAD}`], read: ['/r/a.mjs'] },
  report: { text: `## Summary\n- ${BAD}`, truncated: false, source: 'transcript' },
  tokens: { input: 12400, output: 9800, cache_read: 410000, cache_write_5m: 38000, cache_write_1h: 0 }, usd: 0.88,
  by_model: { 'claude-opus-5-5': { messages: 4, usd: 0.88 } }, estimate: true, unavailable: ['transcript not found'], ...over,
});

test('board B-34 agent detail panel', async () => {
  const { renderAgentDetail } = await import('../dashboard/drawer.js');
  const now = Date.parse('2026-12-15T11:42:00.000Z'); // 12 minutes after the last signal (started + ms)
  const html = renderAgentDetail(adetail(), { now });
  for (const word of ['Asked', 'Did', 'Files', 'Report']) assert.ok(html.includes(`>${word}<`), word);
  assert.ok(html.includes('showing 200 of 350'));
  assert.match(html, /\$0\.8800[^<]*estimate|estimate[^<]*\$0\.8800/);
  assert.ok(html.includes('12,400') || html.includes('12400'), 'tokens');
  assert.ok(html.includes('differs from configured (sonnet)'));
  assert.ok(html.includes('claude-opus-5-5'));
  assert.ok(html.includes('no signal for 12 min'));
  assert.match(html, /<[a-z]+ class="notice[^"]*"[^>]*>[^<]*transcript not found/);
  assert.ok(html.includes(SHOWN), 'hostile text is shown as escaped text');
  assert.ok(!/<img/i.test(html) && !/<script/i.test(html));
  assert.ok(!html.includes('class="md"'), 'the report is not rendered as HTML');
  wellFormed(html);

  // Nothing flagged when the models agree or one is unknown; every reason is a notice; a missing cost is not $0.0000.
  const plain = renderAgentDetail(adetail({ model_seen: 'claude-sonnet-5-5', state: 'done', unavailable: ['no cost data', 'transcript outside projects directory'], usd: null, tokens: null, asked: { text: null, source: null }, report: { text: null, source: null }, did: { total: 0, items: [] }, files: { edited: [], read: [] } }), { now });
  assert.ok(!plain.includes('differs from configured'));
  assert.ok(!plain.includes('no signal'));
  assert.ok(plain.includes('no cost data') && plain.includes('transcript outside projects directory'));
  assert.ok(!plain.includes('$0.0000'));
  assert.ok(!plain.includes('showing'));
  wellFormed(plain);

  // Clicking an agent in the Agents tab asks `<apiBase>/runs/:id/agents/:agentId` and shows the panel; Back returns to the list.
  const urls = [];
  const el = fakeEl();
  const dr = createDrawer({ apiBase: CENTRAL, api: async (u) => { urls.push(u); return u.endsWith('/agents/a1') ? adetail() : (() => { throw new Error('boom'); })(); }, el, drafts: {}, now: () => now });
  dr.open('r1');
  dr.show(detail());
  assert.ok(el.innerHTML.includes('data-agent="a1"'));
  dr.click({ agent: 'a1' });
  await flush();
  assert.deepEqual(urls, [`${CENTRAL}/runs/r1/agents/a1`]);
  assert.ok(el.innerHTML.includes('showing 200 of 350') && el.innerHTML.includes('data-back'));
  dr.show(detail());
  assert.ok(el.innerHTML.includes('showing 200 of 350'), 'a refetch keeps the panel open');
  assert.equal(urls.length, 1, 'and does not ask again');
  dr.click({ back: '1' });
  assert.ok(el.innerHTML.includes('data-agent="a1"') && !el.innerHTML.includes('showing 200'));
  dr.click({ agent: 'a2' });
  await flush();
  assert.ok(el.innerHTML.includes('boom'), 'a failed request is shown as text');
  dr.stop();
  dr.click({ agent: 'a1' });
  await flush();
  assert.equal(urls.length, 2, 'a stopped drawer asks for nothing');
});

const row7 = (over = {}) => ({ run: 'r1', task: 'Fix it', status: 'done', settled: true, created: '2026-12-15T11:00:00.000Z', coverage: 'full', messages: 12, usd: 1.5, unpriced: [], as_of: '2026-11-03', ...over });
const ledger = (over = {}) => ({
  label: 'Estimate from API list prices as of 2026-11-03', as_of: '2026-11-03', totals: { runs: 3, usd: 2 }, cache_hit_rate: 0.41,
  median: { usd: 1.5, messages: 12, over: 3, excluded: 2 },
  runs: [row7(), row7({ run: 'r2', coverage: 'partial', usd: 0.5 }), row7({ run: 'r3', usd: null, coverage: 'none', messages: 0 }), row7({ run: 'r4', usd: 0 })], ...over,
});

test('board B-35 Economics view', async () => {
  const { renderEconomics } = await import('../dashboard/economics.js');
  const run = econ({ working_ms: 65 * 60000, waiting_ms: 4 * 60000, cache_hit_rate: 0.88 });
  const html = renderEconomics(ledger(), run);
  assert.ok(html.includes('Estimate from API list prices as of 2026-11-03'));
  for (const h of ['Run', 'Task', 'Status', 'Created', 'Coverage', 'Messages', 'USD']) assert.ok(html.includes(`<th>${h}`), h);
  assert.ok(!html.includes('<th>Project'));
  assert.ok(html.includes('$1.5000') && html.includes('$0.5000') && html.includes('n/a'));
  assert.equal(html.match(/\$0\.0000/g)?.length, 2, 'only the real zeros (run r4, stage implement) are $0.0000; the unknown costs are n/a');
  assert.equal(html.match(/n\/a/g)?.length, 3, 'the unknown run, stage and model costs');
  assert.match(html, /r2[\s\S]*?partial/);
  assert.ok(html.includes('median $1.5000 over 3 runs (2 excluded: partial or unpriced)'));
  assert.ok(html.includes('1h 05m') && html.includes('4m 00s'), 'working and waiting time');
  assert.ok(html.includes('88%'));
  assert.ok(html.includes('claude-sonnet-5-5') && html.includes('triage'), 'the selected run by stage and by model');
  assert.ok(html.includes('41%'), 'the ledger cache hit rate');
  wellFormed(html);

  assert.ok(renderEconomics(ledger(), econ({ cache_hit_rate: null })).includes('n/a'));
  assert.ok(renderEconomics(ledger({ cache_hit_rate: null, median: { usd: null, messages: null, over: 0, excluded: 0 } }), null).includes('median n/a'));
  assert.ok(renderEconomics(ledger({ runs: [] }), null).includes('No runs with cost data yet.'));
  const err = renderEconomics({ error: `bad ${BAD}` }, null);
  assert.ok(err.includes('role="alert"') && err.includes(`bad ${SHOWN}`));
  const hostile = renderEconomics(ledger({ runs: [row7({ task: BAD, run: BAD })], label: BAD }), econ({ by_stage: { [BAD]: 1 }, by_model: { [BAD]: { usd: 1, tokens: {} } } }));
  assert.ok(hostile.includes(SHOWN) && !/<img/i.test(hostile) && !/<script/i.test(hostile));
  wellFormed(hostile);

  // Central rows: a Project column, unavailable and failing projects listed, the other rows kept.
  const all = ledger({
    runs: [row7({ project: 'app-0a1b2c', project_name: 'App One' }), row7({ run: 'r9', project: 'b-0a1b2d', project_name: BAD })],
    projects: [{ id: 'app-0a1b2c', name: 'App One', available: true, error: null }, { id: 'gone-0a1b2e', name: 'Gone', available: false, error: null }, { id: 'bad-0a1b2f', name: 'Bad', available: true, error: `broken ${BAD}` }],
  });
  const central = renderEconomics(all, null);
  assert.ok(central.indexOf('<th>Project') > -1 && central.indexOf('<th>Project') < central.indexOf('<th>Run'));
  assert.ok(central.includes('App One') && central.includes(SHOWN));
  assert.match(central, /Gone[\s\S]*?unavailable/);
  assert.ok(central.includes(`broken ${SHOWN}`));
  wellFormed(central);

  // The controller loads <apiBase>/economics only while open; the All view loads /projects/economics.
  for (const [apiBase, all_, want] of [[CENTRAL, false, `${CENTRAL}/economics`], ['/api', true, '/api/projects/economics']]) {
    const { createEconomics } = await import('../dashboard/economics.js');
    const urls = [];
    const el = fakeEl();
    const ctl = createEconomics({ apiBase, all: all_, el, baseOf: (p) => `/api/p/${p}`, api: async (u) => { urls.push(u); return u.includes('/runs/') ? detail() : ledger(); } });
    ctl.refresh();
    await flush();
    assert.deepEqual(urls, [], 'nothing is loaded while closed');
    ctl.open();
    await flush();
    assert.deepEqual(urls, [want]);
    assert.equal(el.hidden, false);
    assert.ok(el.innerHTML.includes('Estimate from API list prices'));
    ctl.click({ run: 'r1', project: 'app-0a1b2c' });
    await flush();
    assert.equal(urls.at(-1), `${all_ ? '/api/p/app-0a1b2c' : apiBase}/runs/r1`);
    assert.ok(el.innerHTML.includes('Agents working'), 'the selected run is shown');
    ctl.close();
    const n = urls.length;
    ctl.refresh();
    await flush();
    assert.equal(urls.length, n, 'closed again: nothing loaded');
    ctl.open();
    ctl.stop();
    await flush();
    ctl.open();
    await flush();
    assert.equal(urls.length, n + 1, 'a stopped view requests nothing');
  }
});

test('board B-22 the All projects view is never drawn into a project that appears on a later refresh', async (t) => {
  const NOW_ISO = '2026-12-15T12:00:00.000Z';
  const later = { id: 'later-0a1b2c', name: 'Later', available: true, running: 0, needs_you: 0, cost_today_usd: 0, unreadable: 0, error: null };
  const els = {};
  const make = (id) => ({
    id, innerHTML: '', textContent: '', hidden: false, className: '', dataset: {}, value: '', scrollTop: 0, addEventListener() {}, removeEventListener() {},
    setAttribute() {}, append() {}, remove() {}, focus() {}, matches: () => false, closest: () => null,
  });
  let [lists, boards] = [0, 0];
  const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const saved = {};
  const put = (name, value) => { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  put('document', { getElementById: (id) => (els[id] ??= make(id)), createElement: () => make('new'), body: { append() {} }, querySelectorAll: () => [], activeElement: null });
  put('location', { search: '?t=tok', hash: `#p=${later.id}` });
  put('window', { addEventListener() {} });
  put('EventSource', class { addEventListener() {} close() {} });
  put('setInterval', () => 0);
  put('clearInterval', () => {});
  put('fetch', async (url) => {
    if (url === '/api/projects') return json({ mode: 'central', server_now: NOW_ISO, projects: ++lists === 1 ? [] : [later] });
    if (url === `/api/p/${later.id}/board`) {
      if (++boards === 1) return json(board({ cards: [card()] })); // the All view's own fetch
      return new Promise(() => {}); // the project page's first fetch never answers
    }
    return json({});
  });
  t.after(() => { for (const [name, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, name, d); else delete globalThis[name]; } });
  await import('../dashboard/board.js?boot-order');
  await flush();
  assert.equal(boards, 2, 'the project page started after the All view drew');
  assert.ok(!els.cols.innerHTML.includes('overview'), `the overview was drawn into the project's area: ${els.cols.innerHTML.slice(0, 80)}`);
  assert.equal(els.cols.className, 'board');
});

test('board B-22 a card shows its active time, which ticks only while the task is active or waiting', async () => {
  const wall = { started: '2026-12-01T09:00:00.000Z', ended: '2026-12-06T10:00:00.000Z' };
  const html = (c, serverNow = '2026-12-07T09:00:00.000Z') => renderBoard(board({ server_now: serverNow, cards: [card({ ...wall, ...c })] }));
  const done = html({ status: 'done', state: 'done', active_ms: 125 * 60000 });
  assert.ok(done.includes('2h 05m') && !/120h|121h|\d{3}h/.test(done), 'a finished task shows active time, not days of wall time');
  assert.ok(!done.includes('data-base'), 'a finished task does not tick');
  const live = html({ status: 'running', state: 'active', active_ms: 90 * 60000 });
  assert.match(live, /class="time" data-base="5400000" data-at="\d+"[^>]*>1h 30m</);
  const pr = html({ status: 'pr_open', state: 'pr', active_ms: 30 * 60000 });
  assert.ok(pr.includes('30m 00s') && !pr.includes('data-base'), 'a task waiting for PR review holds still');
  const old = html({ status: 'running', state: 'active' });
  assert.ok(old.includes('data-since'), 'a card without active_ms keeps the wall-clock behaviour');
});
