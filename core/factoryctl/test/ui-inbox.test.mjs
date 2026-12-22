import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBoard, renderCard, renderNeeds } from '../dashboard/board.js';
import { renderDrawer, renderAgentDetail, createDrawer, newUi } from '../dashboard/drawer.js';
import { renderMenu, parseAddress } from '../dashboard/shell.js';

const DASH = fileURLToPath(new URL('../dashboard/', import.meta.url));
const NOW = '2026-12-15T12:00:00.000Z';
const BAD = '<img src=x onerror=alert(1)>"><script>\'&';
const file = (name) => fs.readFileSync(path.join(DASH, name), 'utf8');
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const count = (html, re) => (html.match(re) || []).length;
const wellFormed = (html) => { for (const tag of html.match(/<[^>]*>/g)) assert.match(tag, /^<\/?[a-z0-9]+(?: [\w:-]+(?:="[^"]*")?)*\s*\/?>$/, tag); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const card = (over = {}) => ({
  id: 'r1', title: 'Fix it', issue: null, column: 'implement', stage: 'implement', status: 'running', slice: 1, slices: 1, round: 1, revision: null,
  state: 'active', live: { text: null, running: 0, total: 0, stale: 0 }, chips: [], started: '2026-12-15T11:00:00.000Z', ended: null,
  needs: null, cost: null, cost_refresh: null, status_line: null, ...over,
});
const gated = (id, over = {}) => card({ id, title: `task ${id}`, status: 'awaiting_human', state: 'waiting', needs: { kind: 'gate', gate: 'spec', artifact: 'spec/SPEC.md' }, ...over });
const stopped = (id, over = {}) => card({ id, title: `task ${id}`, status: 'blocked', state: 'blocked', needs: { kind: 'blocked', reason: 'red tests' }, ...over });
const pulled = (id, over = {}) => card({ id, title: `task ${id}`, status: 'pr_open', state: 'pr', needs: { kind: 'pr', url: 'https://github.com/o/r/pull/1', command: null }, ...over });
const board = (cards = [], over = {}) => ({
  repo: 'demo', error: null, server_now: NOW, review_queue_max: 3, columns: [{ id: 'implement', label: 'Implement', count: cards.length }], cards, unreadable: [], hidden_done: 0, ...over,
});
const detail = (c = card(), over = {}) => ({
  id: c.id, task: c.title, status: c.status, branch: `factory/${c.id}`, slice: 1, slices: 1, stages: [], verdicts: [], history: [], events: [], cost: null,
  gates: c.needs?.kind === 'gate' ? [{ name: c.needs.gate, status: 'pending', artifact: c.needs.artifact, requested: 't1' }] : [],
  artifacts: c.needs?.kind === 'gate' ? ['spec/SPEC.md'] : [],
  board: { card: c, rounds: [], agents: [], economics: {} }, ...over,
});

/** board.js over a fake document. `cards` is read on every board request; `post(body)` answers decisions. */
async function page(t, tag, { cards, hash = '', narrow = false, post = () => json({ gate: {}, resumed: false }) }) {
  const els = {};
  const made = [];
  const appended = [];
  const posts = [];
  const make = (id) => {
    const on = {};
    const el = {
      id, on, innerHTML: '', textContent: '', hidden: false, className: '', dataset: {}, value: '', scrollTop: 0, focused: 0,
      addEventListener: (name, fn) => { (on[name] ||= []).push(fn); }, removeEventListener() {}, setAttribute() {}, remove() {}, focus() { el.focused++; },
      append: (child) => { appended.push([id, child]); },
    };
    return el;
  };
  const win = { addEventListener: (name, fn) => { win[name] = fn; } };
  const media = { matches: narrow, addEventListener: (name, fn) => { media.change = fn; } };
  win.matchMedia = () => media;
  const history = [hash];
  let at = 0;
  const loc = { search: '?t=tok', get hash() { return history[at]; }, set hash(v) { if (v !== history[at]) history.splice(++at, history.length, v); } };
  const saved = {};
  const put = (name, value) => { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  const doc = { title: '', getElementById: (id) => (els[id] ??= make(id)), createElement: () => { const el = make('new'); made.push(el); return el; }, body: { append: (child) => appended.push(['body', child]) }, querySelectorAll: () => [], activeElement: null };
  let stream = null;
  put('document', doc);
  put('location', loc);
  put('window', win);
  put('EventSource', class { constructor() { stream = this; } addEventListener() {} close() {} });
  put('setInterval', () => 0);
  put('clearInterval', () => {});
  put('fetch', async (url, init = {}) => {
    if (url === '/api/projects') return json({ mode: 'single', projects: [] });
    if (init.method === 'POST') { posts.push({ url, body: JSON.parse(init.body) }); return post(JSON.parse(init.body)); }
    if (url === '/api/board') return json(board(cards()));
    const id = /^\/api\/runs\/([^/]+)$/.exec(url)?.[1];
    if (id) return json(detail(cards().find((c) => c.id === id) ?? card({ id, status: 'running' })));
    return new Response('# Spec', { status: 200, headers: { 'content-type': 'text/plain' } });
  });
  t.after(() => { for (const [name, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, name, d); else delete globalThis[name]; } });
  await import(`../dashboard/board.js?${tag}`);
  await flush();
  const click = async (el, selector, dataset = {}) => {
    const node = { dataset };
    const target = { dataset, matches: () => false, closest: (s) => (s.split(',').includes(selector) ? node : null) };
    for (const fn of el.on.click || []) fn({ target });
    await flush();
  };
  const panel = () => made.at(-1);
  return {
    els, doc, loc, posts, click, panel, history,
    resize: async (matches) => { media.matches = matches; media.change(); await flush(); },
    host: () => appended.filter(([, c]) => c === panel()).at(-1)?.[0],
    pick: (id) => click(els.needs, '[data-need]', { need: id }),
    act: (decision, run = 'g1') => click(panel(), 'button[data-act]', { act: decision, run, gate: 'spec' }),
    type: (value, key = 'g1/spec') => { for (const fn of panel().on.input) fn({ target: { value, dataset: { key } } }); },
    go: async (next) => { loc.hash = next; win.hashchange(); await flush(); },
    live: async () => { stream.onmessage({ data: 'changed' }); await new Promise((r) => setTimeout(r, 1100)); await flush(); },
  };
}

test('ui B-19 run panel', async (t) => {
  const c = card({ issue: 7, title: 'Fix it', round: 2, slices: 2, status_line: { text: 'Added the <check>', from: 'verify.json' }, live: { running: 1 } });
  const html = renderDrawer(detail(c, { slices: 2, unattended: true, arch_needed: false, stages: [{ id: 'spec', status: 'ok' }] }), newUi());
  wellFormed(html);
  for (const s of ['aria-label="Running"', '#7', 'factory/r1', 'Fix it', 'Added the &lt;check&gt;', 'slice 1/2', 'round 2', 'unattended', 'no design discussion needed', 'class="pipeline"']) assert.ok(html.includes(s), s);
  assert.match(html, /<button[^>]*data-expand="1"[^>]*aria-pressed="false"[^>]*>Expand<\/button>/);
  const stop = renderDrawer(detail(stopped('s', { status_line: { text: 'old summary' } }), { reason: 'gate <red>' }), newUi());
  assert.match(stop, /<p class="d-sum bad">gate &lt;red&gt;<\/p>/);
  assert.ok(!stop.includes('old summary'));

  const el = { innerHTML: '', className: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: async () => '', el });
  dr.open('r1');
  dr.show(detail());
  dr.click({ expand: '1' });
  assert.equal(el.className, 'drawer wide');
  assert.match(el.innerHTML, /data-expand="1"[^>]*aria-pressed="true"/);
  dr.click({ tab: 'gates' });
  dr.show(detail());
  assert.match(el.innerHTML, /aria-selected="true" data-tab="gates"/);
  assert.equal(el.className, 'drawer wide', 'kept across live updates');
  const css = file('board.css');
  assert.match(css, /\.drawer\s*\{[^}]*width:\s*min\(680px, 100%\)/);
  assert.match(css, /\.drawer\.wide\s*\{[^}]*width:/);

  // Focus stays on the same control when a live update redraws the panel.
  const focused = [];
  const nodes = () => [{ dataset: { tab: 'agents' }, focus: () => focused.push('agents') }, { dataset: { tab: 'log' }, focus: () => focused.push('log') }];
  const doc = { activeElement: { dataset: { tab: 'log' } } };
  const node = { innerHTML: '', scrollTop: 0, hidden: true, focus() {}, ownerDocument: doc, contains: () => true, querySelectorAll: (s) => (s.startsWith('button') ? nodes() : []) };
  const two = createDrawer({ apiBase: '/api', api: async () => '', el: node });
  two.open('r1');
  two.show(detail());
  assert.equal(focused.at(-1), 'log');

  const p = await page(t, 'panel', { cards: () => [card()] });
  let back = 0;
  p.els.cols.querySelectorAll = () => [{ dataset: { k: 'r-r1' }, focus: () => back++ }];
  await p.click(p.els.cols, 'article.card[data-run]', { run: 'r1' });
  assert.equal(p.panel().hidden, false);
  assert.equal(p.host(), 'body', 'over the board');
  await p.click(p.panel(), '[data-close]', { close: '1' });
  assert.equal(p.panel().hidden, true);
  assert.equal(back, 1, 'focus returns to the card that opened it');
});

test('ui B-20 what happened and rounds', () => {
  const d = detail(card(), {
    stages: [
      { id: 'triage', status: 'ok', started: '2026-12-15T09:00:00.000Z', ended: '2026-12-15T09:01:00.000Z' },
      { id: 'implement', status: 'running', started: '2026-12-15T11:00:00.000Z', ended: null },
      { id: 'pr', status: 'pending' },
    ],
    history: [{ ts: '2026-12-15T10:30:00.000Z', stage: 'verify', data: { verdict: 'REJECT', findings: `- no test ${BAD}\nmore`, slice: 1 } }],
    gates: [{ name: 'spec', status: 'approved', by: 'alice', requested: '2026-12-15T09:30:00.000Z', decided: '2026-12-15T09:40:00.000Z' }],
    events: [{ ts: '2026-12-15T11:30:00.000Z', type: 'guard.blocked', data: { reason: 'no push' } }, { ts: '2026-12-15T11:31:00.000Z', type: 'hook.PreToolUse', data: {} }],
    verdicts: [{ ts: NOW, stage: 'verify', line: 'FACTORY_GATES: level=full status=RED passed=2 failed=1' }],
    revert_check: { result: 'PASS', detail: 'x' },
  });
  const html = renderDrawer(d, newUi());
  wellFormed(html);
  assert.ok(!/<img|<script/i.test(html));
  const feed = /<ol class="feed"[^>]*>[^]*?<\/ol>/.exec(html)?.[0];
  assert.ok(html.includes('What happened') && feed);
  const items = feed.match(/<li[^]*?<\/li>/g).map((li) => li.replace(/<time>[^]*?<\/time>|<svg[^]*?<\/svg>|<[^>]*>/g, '').trim());
  assert.equal(items.length, 6);
  for (const [i, re] of [/Blocked a tool call: no push/, /implement started/, /verify: rejected round 1: - no test/, /alice approved spec/, /spec waiting for approval/, /triage finished/].entries()) assert.match(items[i], re);
  assert.ok(!renderDrawer(detail(), newUi()).includes('What happened'), 'nothing to tell');

  const rounds = [{ slice: 1, round: 1, gate: { result: 'PASS' }, verifier: { result: 'REJECT' }, critic: { result: 'pending' } }];
  const gates = renderDrawer({ ...d, board: { ...d.board, rounds } }, newUi({ tab: 'gates' }));
  const order = ['gate PASS', 'no test', 'FACTORY_GATES: level=full status=RED passed=2 failed=1', 'REVERT_CHECK: PASS', 'Approval &quot;spec&quot;'].map((s) => gates.indexOf(s.replace(/&quot;/g, '"')));
  assert.ok(order.every((n) => n > 0) && [...order].sort((a, b) => a - b).join() === order.join(), `${order}`);
  assert.ok(!gates.includes('class="card"'), 'findings are not cards to click');
});

test('ui B-21 inbox list', async (t) => {
  const cards = [pulled('p1'), stopped('s1'), gated('g1', { issue: 4, title: BAD }), gated('g2'), pulled('p2', { needs: { kind: 'pr', url: null, command: 'git diff main...x' } }), card()];
  const list = renderNeeds(board(cards), { apiBase: '/api', selected: 'g2' });
  wellFormed(list);
  assert.ok(!/<img|<script/i.test(list) && list.includes('Needs you (5)') && list.includes('#4'));
  assert.deepEqual([...list.matchAll(/data-need="(\w+)"/g)].map((m) => m[1]), ['g1', 'g2', 's1', 'p1', 'p2'], 'approvals, stopped, pull requests');
  assert.match(list, /<article class="irow on" data-need="g2"/);
  assert.match(list, /<button[^>]*data-k="i-g2"[^>]*>task g2<\/button>/);
  assert.match(list, /<code>git diff main\.\.\.x<\/code>/);
  const menu = renderMenu({ cards, view: 'inbox' });
  assert.match(menu, /<a class="item on" data-k="v-inbox" aria-current="page" href="#v=inbox">[^]*?Inbox<span class="n">5<\/span><\/a>/);
  assert.ok(menu.indexOf('v-inbox') < menu.indexOf('v-runs'));
  assert.equal(parseAddress('#v=inbox').view, 'inbox');

  const css = file('board.css');
  assert.match(css, /\.split\.inbox \.needs\s*\{[^}]*340px/);
  assert.match(css, /\.needs\s*\{[^}]*display:\s*none/, 'no strip on the board');
  assert.match(css, /\.split\.inbox \.board\s*\{[^}]*display:\s*none/);
  assert.match(file('board.html'), /<div id="split" class="split">\s*<section id="needs"/);
  const coarse = /@media \(pointer: coarse\) \{([\s\S]*?)\n\}/.exec(css)[1];
  for (const s of ['.irow', '.irow a', '.decide a']) assert.ok(coarse.includes(s), s);

  await t.test('wide: the first is selected beside the list', async (s) => {
    const p = await page(s, 'inbox-wide', { cards: () => cards.slice(0, 3), hash: '#v=inbox' });
    assert.equal(p.els.title.textContent, 'Inbox');
    assert.equal(p.els.split.className, 'split inbox');
    assert.equal(p.host(), 'split');
    assert.equal(p.panel().hidden, false);
    assert.match(p.panel().innerHTML, /data-run="g1"/);
    assert.match(p.panel().innerHTML, /aria-selected="true" data-tab="documents"/);
    assert.ok(!p.panel().innerHTML.includes('data-close') && !p.panel().innerHTML.includes('data-expand'));
    assert.equal(p.panel().focused, 0, 'focus stays where it was');
    assert.equal(p.loc.hash, '#v=inbox', 'selecting by itself writes no history');
    await p.pick('s1');
    assert.equal(p.loc.hash, '#v=inbox&run=s1');
    await p.live();
    assert.match(p.panel().innerHTML, /aria-selected="true" data-tab="gates"/);
    assert.match(p.els.needs.innerHTML, /<article class="irow on" data-need="s1"/);
    await p.go('#v=runs');
    assert.equal(p.els.split.className, 'split');
    assert.equal(p.panel().hidden, true);
    assert.equal(p.els.title.textContent, 'Runs');
    await p.go('#v=inbox');
    assert.equal(p.panel().hidden, false);
    await p.go('#v=inbox'); // the project list refresh follows the same address
    assert.equal(p.panel().hidden, false);
  });
  await t.test('narrow: the list first, then the run', async (s) => {
    const p = await page(s, 'inbox-narrow', { cards: () => cards.slice(0, 3), hash: '#v=inbox', narrow: true });
    assert.equal(p.panel().hidden, true);
    await p.pick('s1');
    assert.equal(p.panel().hidden, false);
    assert.equal(p.host(), 'body');
    assert.ok(p.panel().innerHTML.includes('data-close'));
    await p.go('#v=inbox'); // Back
    assert.equal(p.panel().hidden, true);
  });
  await t.test('the window changes width', async (s) => {
    const p = await page(s, 'inbox-resize', { cards: () => cards.slice(0, 3), hash: '#v=inbox' });
    await p.resize(true);
    assert.equal(p.panel().hidden, true, 'a run nobody picked gives way to the list');
    await p.resize(false);
    assert.equal(p.host(), 'split');
    assert.equal(p.panel().hidden, false);
    await p.pick('s1');
    await p.resize(true);
    assert.equal(p.host(), 'body');
    assert.ok(p.panel().innerHTML.includes('data-close'), 'the picked run stays, now over the list');
    assert.equal(p.loc.hash, '#v=inbox&run=s1');
  });
  await t.test('focus stays where the operator put it', async (s) => {
    const p = await page(s, 'panel-focus', { cards: () => cards.slice(0, 3) });
    let back = 0;
    p.els.cols.querySelectorAll = () => [{ dataset: { k: 'r-g1' }, focus: () => back++ }];
    await p.click(p.els.cols, 'article.card[data-run]', { run: 'g1' });
    await p.click(p.els.menu, 'a');
    assert.equal(p.panel().hidden, true);
    assert.equal(back, 0, 'the Runs link keeps the focus');
    let link = 0;
    p.els.needs.querySelectorAll = () => [{ dataset: { k: 'g-p1' }, focus: () => link++ }];
    p.doc.activeElement = { dataset: { k: 'g-p1' }, tagName: 'A' };
    await p.live();
    assert.ok(link > 0, 'a row link keeps the focus across updates');
    assert.match(renderNeeds(board([pulled('p1')])), /<a data-k="g-p1" /);
  });
});

test('ui B-22 decision bar', () => {
  const gate = renderDrawer(detail(gated('g1')), newUi());
  wellFormed(gate);
  const bar = /<div class="decide">[^]*$/.exec(gate)[0];
  assert.match(bar, /<textarea[^>]*data-key="g1\/spec"/);
  assert.match(bar, /<button[^>]*data-act="approve"[^>]*>Approve spec<\/button>\s*<button[^>]*data-act="reject"[^>]*>Request changes<\/button>/);
  assert.ok(gate.indexOf('class="decide"') > gate.indexOf('class="d-body"'), 'below the content');
  assert.match(file('board.css'), /\.decide\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0/);

  const pr = renderDrawer(detail(pulled('p')), newUi());
  assert.match(pr, /<div class="decide">[^]*<a [^>]*href="https:\/\/github\.com\/o\/r\/pull\/1"[^>]*>Review on GitHub<\/a>/);
  const diff = renderDrawer(detail(pulled('p', { needs: { kind: 'pr', url: null, command: `git diff main...${BAD}` } })), newUi());
  wellFormed(diff);
  assert.ok(!diff.includes('href=') && !/<img|<script/i.test(diff));
  assert.match(diff, /<code>git diff main\.\.\.[^<]*<\/code>\s*<button[^>]*data-copy="git diff[^"]*"[^>]*>Copy<\/button>/);
  const stop = renderDrawer(detail(stopped('s')), newUi());
  assert.match(stop, /<div class="decide">[^]*red tests[^]*To continue this run, use <code>\/factory:resume<\/code> in Claude Code\./);
  assert.ok(!renderDrawer(detail(), newUi()).includes('class="decide"'));

  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const copied = [];
  const dr = createDrawer({ apiBase: '/api', api: async () => '', el, copy: async (text) => copied.push(text) });
  dr.open('p');
  dr.show(detail(pulled('p', { needs: { kind: 'pr', url: null, command: 'git diff a...b' } })));
  dr.click({ copy: 'git diff a...b' });
  return flush().then(() => {
    assert.deepEqual(copied, ['git diff a...b']);
    assert.match(el.innerHTML, />Copied<\/button>/);
  });
});

test('ui B-23 after a decision', async (t) => {
  for (const [decision, resumed, text] of [
    ['approve', true, 'Approved. The run is continuing.'], ['approve', false, 'Approved. Continue in your Claude Code session.'],
    ['reject', true, 'Changes requested. The run is continuing.'], ['reject', false, 'Changes requested. Continue in your Claude Code session.'],
  ]) {
    await t.test(text, async (s) => {
      let cards = [gated('g1'), gated('g2')];
      const p = await page(s, `decided-${decision}-${resumed}`, { cards: () => cards, hash: '#v=inbox', post: () => json({ gate: {}, resumed }) });
      if (decision === 'reject') p.type('change it');
      await Promise.all([p.act(decision), p.act(decision)]);
      assert.equal(p.posts.length, 1, 'sent once');
      assert.ok(p.panel().innerHTML.includes(text), p.panel().innerHTML);
      assert.ok(!p.panel().innerHTML.includes('data-act='));
      cards = [gated('g2'), card({ id: 'g1', title: 'task g1' })];
      await p.live();
      assert.match(p.panel().innerHTML, /factory\/g1/, 'the selection stays');
      assert.ok(p.panel().innerHTML.includes(text));
      await p.pick('g2');
      await p.live();
      assert.ok(p.panel().innerHTML.includes('data-act="approve"') && !p.panel().innerHTML.includes(text));
    });
  }
});

test('ui B-24 refused decisions', async (t) => {
  const p = await page(t, 'refused', { cards: () => [gated('g1')], hash: '#v=inbox', post: () => json({ error: 'comment <required>' }, 400) });
  let box = 0;
  p.panel().querySelectorAll = (s) => (s === 'textarea' ? [{ dataset: { key: 'g1/spec' }, focus: () => box++, value: '' }] : []);
  p.type('   ');
  await p.act('reject');
  assert.equal(p.posts.length, 0);
  assert.match(p.panel().innerHTML, /<p class="err" role="alert">Write a comment saying what to change, then press Request changes\.<\/p>/);
  assert.equal(box, 1, 'focus is in the box');
  p.type('keep me');
  await p.act('reject');
  assert.equal(p.posts.length, 1);
  assert.match(p.panel().innerHTML, /<p class="err" role="alert">comment &lt;required&gt;<\/p>/);
  assert.equal(p.els.error.textContent, 'comment <required>');
  assert.match(p.panel().innerHTML, />keep me<\/textarea>/);
  assert.equal(box, 2);
});

test('ui B-25 empty inbox', async (t) => {
  const html = renderNeeds(board([card()]));
  assert.ok(html.includes('Nothing needs you') && html.includes('Approvals, stopped runs and pull requests to review show up here.'));
  assert.ok(!renderMenu({ cards: [card()], view: 'inbox' }).includes('Inbox<span'), 'no badge');
  const p = await page(t, 'empty-inbox', { cards: () => [card()], hash: '#v=inbox' });
  assert.ok(p.els.needs.innerHTML.includes('Nothing needs you'));
  assert.equal(p.panel().hidden, true);
});

test('ui B-26 update while typing', async (t) => {
  let cards = [gated('g1')];
  const p = await page(t, 'typing', { cards: () => cards, hash: '#v=inbox' });
  await p.live();
  const before = p.panel().innerHTML;
  p.type('half <written>');
  p.doc.activeElement = { tagName: 'TEXTAREA', dataset: { key: 'g1/spec' } };
  p.panel().scrollTop = 77;
  cards = [gated('g1', { title: 'renamed' })];
  await p.live();
  assert.equal(p.panel().innerHTML, before, 'the box is not redrawn');
  assert.equal(p.panel().scrollTop, 77);
  p.doc.activeElement = null;
  await p.go('#v=runs');
  await p.click(p.els.cols, 'article.card[data-run]', { run: 'g1' });
  await p.live();
  assert.match(p.panel().innerHTML, />half &lt;written&gt;<\/textarea>/);
});

test('ui B-27 one agent sections', () => {
  const a = { agent: 'factory-implementer', stage: 'implement', state: 'done', ms: 1000, asked: { text: 'q' }, report: { text: 'r' }, did: { total: 0, items: [] }, files: {}, unavailable: [] };
  const html = renderAgentDetail(a);
  wellFormed(html);
  const order = ['<h4>Asked</h4>', '<h4>Report</h4>', '>Did</summary>', '>Files</summary>', '>Tokens</summary>'].map((s) => html.indexOf(s));
  assert.ok(order.every((n) => n > 0) && [...order].sort((x, y) => x - y).join() === order.join(), `${order}`);
  assert.equal(count(html, /<details>/g), 3, 'closed');

  // An opened section stays open when a live update redraws the panel.
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: async () => a, el });
  dr.open('r1');
  dr.show(detail());
  dr.click({ agent: 'a1' });
  return flush().then(() => {
    dr.click({ sec: 'did' });
    dr.show(detail());
    assert.equal(count(el.innerHTML, /<details open>/g), 1);
    assert.match(el.innerHTML, /<details open><summary data-sec="did">/);
  });
});

test('ui review: a finished run keeps its summary, and its reason is not shown as a failure', () => {
  const done = card({ state: 'done', status: 'done', status_line: { text: 'Added the check', from: 'pr-body.md' } });
  const html = renderDrawer(detail(done, { reason: 'merged' }), newUi());
  assert.match(html, /<p class="d-sum">Added the check<\/p>/);
  assert.ok(!html.includes('d-sum bad'));
});

test('ui review: What happened counts rounds by slice, as the Gates tab does', () => {
  const v = (minute, stage, verdict, slice) => ({ ts: `2026-12-15T10:${minute}:00.000Z`, stage, data: { verdict, findings: '', slice } });
  const history = [v('01', 'verify', 'REJECT', 1), v('02', 'verify', 'ACCEPT', 1), v('03', 'critique', 'ACCEPT', 1), v('04', 'verify', 'ACCEPT', 2)];
  const html = renderDrawer(detail(card(), { history, slices: 2 }), newUi());
  for (const s of ['verify: rejected slice 1 round 1', 'verify: accepted slice 1 round 2', 'critique: accepted slice 1 round 2', 'verify: accepted slice 2 round 1']) assert.ok(html.includes(s), s);
  assert.ok(renderDrawer(detail(card(), { history: history.slice(0, 3) }), newUi()).includes('critique: accepted round 2'));
});

test('ui review: the caret stays in place when agent details redraw the panel', async () => {
  const selected = [];
  const box = () => ({ dataset: { key: 'g1/spec' }, focus() {}, setSelectionRange: (a, b) => selected.push([a, b]) });
  const doc = { activeElement: null };
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {}, ownerDocument: doc, contains: () => true, querySelectorAll: (s) => (s.startsWith('button') ? [box()] : []) };
  let answer;
  const dr = createDrawer({ apiBase: '/api', api: () => new Promise((r) => { answer = r; }), el });
  dr.open('g1');
  dr.show(detail(gated('g1')));
  dr.click({ agent: 'a1' });
  doc.activeElement = { ...box(), selectionStart: 3, selectionEnd: 5 };
  answer({ agent: 'x', unavailable: [] });
  await flush();
  assert.deepEqual(selected.at(-1), [3, 5]);
});

test('ui review: a copy that fails says so', async () => {
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: async () => '', el, copy: async () => { throw new Error('denied'); } });
  dr.open('p');
  dr.show(detail(pulled('p', { needs: { kind: 'pr', url: null, command: 'git diff a...b' } })));
  dr.click({ copy: 'git diff a...b' });
  await flush();
  assert.match(el.innerHTML, /role="alert">Could not copy\. Select the command and copy it\./);
  assert.ok(el.innerHTML.includes('<code>git diff a...b</code>') && !el.innerHTML.includes('>Copied<'));
});

test('ui review: quiet and idle live lines are greyer, and a small cost is not zero', () => {
  assert.match(renderCard(card({ live: { stale: 1 } }), 0), /class="line live quiet"/);
  assert.match(renderCard(card(), 0), /class="line live idle"/);
  const css = file('board.css');
  assert.match(css, /\.live\.quiet\s*\{[^}]*var\(--text-2\)/);
  assert.match(css, /\.live\.idle\s*\{[^}]*var\(--text-3\)/);
  const one = renderBoard(board([card({ cost: { usd: 0.0012, coverage: 'full' } })]));
  assert.ok(one.includes('>&lt;$0.01</span>') && !one.includes('~$0.00') && one.includes('$0.0012'));
});
