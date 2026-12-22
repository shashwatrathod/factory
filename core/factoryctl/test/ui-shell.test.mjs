import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBoard, renderColumns, paint } from '../dashboard/board.js';
import { renderDrawer, createDrawer, newUi } from '../dashboard/drawer.js';
import { buildNav, parseHash, renderNav } from '../dashboard/nav.js';

const DASH = fileURLToPath(new URL('../dashboard/', import.meta.url));
const NOW = '2026-12-15T12:00:00.000Z';
const APP = 'app-one-1a2b3c';
const file = (name) => fs.readFileSync(path.join(DASH, name), 'utf8');
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const count = (html, re) => (html.match(re) || []).length;

const col = (id, label, over = {}) => ({ id, label, stages: [id], role: id, model: 'sonnet', kind: 'agent', count: 0, dimmed: false, ...over });
const card = (over = {}) => ({
  id: 'r1', title: 'Fix it', issue: null, column: 'implement', stage: 'implement', status: 'running', slice: 1, slices: 1, round: 1, revision: null,
  state: 'active', live: { text: null, running: 0, total: 0, stale: 0, mode: 'agents' }, chips: [], started: '2026-12-15T11:00:00.000Z', ended: null,
  needs: null, cost: null, cost_refresh: null, status_line: null, ...over,
});
const board = (over = {}) => ({
  repo: 'demo', error: null, server_now: NOW, review_queue_max: 3, columns: [col('implement', 'Implement'), col('done', 'Done', { kind: 'done', role: '' })],
  cards: [], unreadable: [], hidden_done: 0, ...over,
});
const detail = (over = {}) => ({
  id: 'r1', task: 'Fix it', status: 'running', branch: 'factory/r1', slice: 1, slices: 1, stages: [], gates: [], verdicts: [], history: [], events: [], artifacts: [], cost: null,
  board: { card: card(), rounds: [], agents: [], economics: {} }, ...over,
});
const html = (c) => renderColumns(board({ cards: [c] }));

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Boots board.js over a fake document. `routes(url)` answers every request but the project list. */
async function page(t, tag, routes, { hash = '', mode = 'single', projects } = {}) {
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
  const win = {};
  let stream = null;
  const saved = {};
  const put = (name, value) => { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  const doc = { title: '', getElementById: (id) => (els[id] ??= make(id)), createElement: () => { const el = make('new'); made.push(el); return el; }, body: { append() {} }, querySelectorAll: () => [], activeElement: null };
  // Like a browser's: assigning a new hash adds an entry and drops the ones ahead; `back` only moves.
  const history = [hash];
  let at = 0;
  const loc = {
    search: '?t=tok',
    get hash() { return history[at]; },
    set hash(v) { if (v !== history[at]) { history.splice(++at, history.length, v); } },
  };
  put('document', doc);
  put('location', loc);
  put('window', { addEventListener: (name, fn) => { win[name] = fn; } });
  put('EventSource', class { constructor() { stream = this; } addEventListener() {} close() {} });
  put('setInterval', () => 0);
  put('clearInterval', () => {});
  put('fetch', async (url) => {
    if (url === '/api/projects' && projects?.()) return projects();
    if (url === '/api/projects') return json({ mode,server_now: NOW, projects: [{ id: APP, name: 'demo', available: true }] });
    urls.push(url);
    return routes(url);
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
  return {
    els, urls, doc, loc, click, win, history,
    back: async () => { at--; win.hashchange(); await flush(); },
    stream: () => stream,
    drawer: () => made.at(-1),
    go: async (next) => { loc.hash = next; win.hashchange(); await flush(); },
    live: async () => { stream.onmessage({ data: 'changed' }); await new Promise((r) => setTimeout(r, 1100)); await flush(); },
  };
}

test('ui B-09 sidebar', async () => {
  const { renderMenu } = await import('../dashboard/shell.js');
  const cards = [card(), card({ id: 'b', state: 'blocked' }), card({ id: 'c', state: 'done' })];
  const menu = renderMenu({ cards });
  assert.match(menu, /<a class="item on"[^>]*href="#v=runs"[^>]*>[^]*Runs[^]*<span class="n">2<\/span><\/a>/);
  assert.match(renderMenu({ cards, project: APP }), new RegExp(`href="#p=${APP}&amp;v=runs"`));
  assert.ok(!renderMenu({ cards: [] }).includes('class="n"'), 'no badge at zero');
  assert.equal(renderMenu({ all: true, cards }), '', 'Runs is hidden on All projects');

  const shell = file('board.html');
  const side = /<div class="side"[^>]*>[^]*?<\/div>\s*<main/.exec(shell)?.[0];
  assert.ok(side, 'a sidebar');
  for (const id of ['head', 'menu', 'econ-open', 'nav', 'live']) assert.ok(side.includes(`id="${id}"`), id);
  assert.match(side, /<button id="econ-open"[^>]*>Costs<\/button>/);

  const drawn = renderBoard(board({ cards: [card({ status: 'pr_open', state: 'pr' })] }));
  assert.match(drawn, /<h1>[^]*demo[^]*<\/h1>\s*<span class="queue">review queue 1\/3<\/span>/);
  assert.ok(!renderBoard(board({ review_queue_max: null })).includes('review queue'));
  assert.ok(renderNav(buildNav({ mode: 'central', projects: [{ id: APP, name: 'demo' }] }, parseHash(''))).includes('<p class="group">Projects</p>'));
  assert.equal(renderNav(buildNav({ mode: 'single', projects: [] })), '');
});

test('ui B-09 sidebar follows the page', async (t) => {
  const p = await page(t, 'sidebar', (url) => (url === '/api/board' ? json(board({ cards: [card()] })) : json({})));
  assert.match(p.els.menu.innerHTML, /Runs[^]*<span class="n">1<\/span>/);
  assert.equal(p.els['econ-open'].hidden, false);
  p.stream().onopen();
  assert.equal(p.els.live.textContent, 'Live');
  p.stream().onerror();
  assert.equal(p.els.live.textContent, 'Disconnected, retrying');
});

test('ui B-09 the Runs link keeps focus across refetches', async (t) => {
  let cards = [card()];
  const p = await page(t, 'menu-focus', () => json(board({ cards })));
  const menu = p.els.menu;
  let [writes, focused, html] = [0, 0, menu.innerHTML];
  Object.defineProperty(menu, 'innerHTML', { get: () => html, set: (v) => { writes++; html = v; } });
  const link = { dataset: { k: 'v-runs' }, focus: () => { focused++; } };
  menu.querySelector = () => link;
  p.doc.activeElement = link;
  assert.match(html, /<a [^>]*data-k="v-runs"/);
  await p.live();
  assert.deepEqual([writes, focused], [0, 0], 'unchanged, so not written');
  cards = [card(), card({ id: 'r2' })];
  await p.live();
  assert.deepEqual([writes, focused], [1, 1], 'a new count is written and focus returns');
  p.doc.activeElement = null;
  cards = [card()];
  await p.live();
  assert.deepEqual([writes, focused], [2, 1], 'focus is not taken');
});

test('ui B-09 opening a run closes Costs, which would cover it', async (t) => {
  const p = await page(t, 'costs-cover', (url) => {
    if (url === '/api/board') return json(board({ cards: [card(), card({ id: 'r2' })] }));
    if (url === '/api/economics') return json({ runs: [] });
    return json(detail());
  });
  const openCosts = async () => { for (const fn of p.els['econ-open'].on.click) fn({ target: {} }); await flush(); assert.equal(p.els.economics.hidden, false); };
  await openCosts();
  await p.click(p.els.cols, 'article.card[data-run]', { run: 'r1' });
  assert.equal(p.els.economics.hidden, true);
  await openCosts();
  await p.go(p.loc.hash); // the project list refresh follows the address again
  assert.equal(p.els.economics.hidden, false, 'Costs stays while the run does not change');
  await p.click(p.els.cols, 'article.card[data-run]', { run: 'r1' });
  assert.equal(p.els.economics.hidden, true, 'the already open run is shown too');
  await openCosts();
  await p.go('#v=runs&run=r2'); // Forward
  assert.equal(p.els.economics.hidden, true);
});

test('ui B-15 nothing covers the place navigated to', async (t) => {
  const routes = (url) => {
    if (url.endsWith('/economics')) return json({ runs: [] });
    if (url.endsWith('/board')) return json(board({ cards: [card()] }));
    return json(detail());
  };
  for (const [tag, hash] of [['same', `#p=${APP}`], ['other', `#p=${APP}&v=runs`], ['all', '#all']]) {
    await t.test(tag, async (s) => {
      const p = await page(s, `uncover-${tag}`, routes, { hash, mode: 'central' });
      const openCosts = async () => { for (const fn of p.els['econ-open'].on.click) fn({ target: {} }); await flush(); assert.equal(p.els.economics.hidden, false); };
      await openCosts();
      await p.click(p.els.nav, 'none');
      assert.equal(p.els.economics.hidden, false);
      await p.click(p.els.nav, 'a'); // the current project's link, or All projects
      assert.equal(p.els.economics.hidden, true);
    });
  }
  await t.test('Back from an open run', async (s) => {
    const p = await page(s, 'uncover-back', routes, { hash: '#v=runs' });
    await p.click(p.els.cols, 'article.card[data-run]', { run: 'r1' });
    for (const fn of p.els['econ-open'].on.click) fn({ target: {} });
    await flush();
    await p.back();
    assert.equal(p.els.economics.hidden, true);
  });
});

test('ui B-17 a server restarted with a new token says the link is out of date', async (t) => {
  let answer = null;
  const p = await page(t, 'restarted', () => json(board({ cards: [card()] })), { projects: () => answer?.() });
  answer = () => { throw new TypeError('Failed to fetch'); };
  p.stream().onerror();
  await flush();
  assert.equal(p.els.stopped.hidden, false);
  assert.ok(!p.els.error.textContent, 'a stopped server is not reported twice');
  answer = () => json({ error: 'missing or wrong token' }, 401);
  p.stream().onerror();
  await flush();
  assert.equal(p.els.error.textContent, 'This link is out of date. Open the address printed by the dashboard command.');
  assert.equal(p.els.stopped.hidden, true);
});

test('ui B-11 everything clickable is 44px high for a coarse pointer', () => {
  const block = /@media \(pointer: coarse\) \{([\s\S]*?)\n\}/.exec(file('board.css'))[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...block.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => [m[1].split(',').map((s) => s.trim()), m[2]]);
  const has = (selector, declaration) => assert.ok(rules.some(([s, body]) => s.includes(selector) && declaration.test(body)), `${selector} ${declaration}`);
  for (const s of ['button', 'select', 'summary', 'textarea', '.item', '.nav-tab', '.older-run', '.ov-list li', '.need a', '.ov-list a', '.overview a']) has(s, /(^|[^-])min-height:\s*44px/);
  // A table row ignores min-height; height is its minimum.
  for (const s of ['tr[data-agent]', 'tr.pick', '.overview tr']) has(s, /(^|[^-])height:\s*44px/);
  // A link inside prose grows its hit area without moving the lines.
  has('.md a', /padding-block:\s*14px/);
});

test('ui B-10 tokens and contrast', () => {
  const css = file('board.css');
  const root = /:root\s*\{([^}]*)\}/.exec(css)[1];
  assert.match(root, /color-scheme:\s*dark;/);
  assert.ok(!/prefers-color-scheme/.test(css), 'no light-scheme block');
  const tokens = {
    bg: '#08090a', surface: '#0f1011', raised: '#16181a', hover: '#1c1e21', border: '#23252a', 'border-2': '#34373e', text: '#f7f8f8', 'text-2': '#d0d6e0',
    'text-3': '#8a8f98', faint: '#62666d', accent: '#5e6ad2', 'on-accent': '#ffffff', 'accent-text': '#8b95f0', bad: '#f07a7a',
  };
  for (const [name, value] of Object.entries(tokens)) assert.match(root, new RegExp(`--${name}:\\s*${value};`), name);
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const fg of ['text', 'text-3', 'accent-text', 'bad']) {
    for (const bg of ['bg', 'surface', 'raised', 'hover']) {
      const ratio = (lum(tokens[fg]) + 0.05) / (lum(tokens[bg]) + 0.05);
      assert.ok(ratio >= 4.5, `--${fg} on --${bg}: ${ratio}`);
    }
  }
  assert.ok(!/(^|[;{\s])color:\s*var\(--faint\)/.test(css), '--faint is never a text colour');
});

test('ui B-11 narrow, touch, motion', async (t) => {
  const css = file('board.css');
  const media = (query) => new RegExp(`@media \\(${query}\\) \\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1] ?? '';
  const narrow = media('max-width: 760px');
  assert.match(narrow, /\.menu-btn\s*\{[^}]*display:\s*(block|inline-block)/);
  assert.match(narrow, /\.app\.open \.side\s*\{[^}]*visibility:\s*visible/);
  assert.match(narrow, /\.board\s*\{[^}]*flex-direction:\s*column/);
  assert.match(narrow, /\.col\[data-rail\]\s*\{[^}]*display:\s*none/);
  assert.match(media('max-width: 640px'), /\.nav-select\s*\{\s*display:\s*block/);
  assert.match(media('pointer: coarse'), /button[^{]*\{[^}]*min-height:\s*44px/);
  assert.match(media('prefers-reduced-motion: reduce'), /\*[^{]*\{[^}]*transition:\s*none !important;[^}]*animation:\s*none !important/);
  assert.match(file('board.html'), /<button id="menu-btn" class="menu-btn"[^>]*>Menu<\/button>/);
  const drawn = [renderBoard(board({ cards: [card({ chips: [{ slice: 1, round: 1 }], cost: { usd: 1, coverage: 'full' } })] })), renderDrawer(detail(), newUi()), file('board.html')];
  for (const h of drawn) assert.ok(!/\sstyle=/.test(h));

  const p = await page(t, 'menu', () => json(board()));
  p.doc.getElementById('app').className = 'app';
  await p.click(p.els['menu-btn'], 'none');
  assert.equal(p.els.app.className, 'app open');
  await p.go('#v=runs');
  assert.equal(p.els.app.className, 'app', 'choosing a place closes the menu');
});

test('ui B-11 the opened sidebar closes without an address change', async (t) => {
  const p = await page(t, 'menu-close', () => json(board()), { hash: '#v=runs' });
  const app = p.doc.getElementById('app');
  const open = async () => { app.className = 'app'; await p.click(p.els['menu-btn'], 'none'); assert.equal(app.className, 'app open'); };
  await open();
  await p.click(p.els.side, 'a'); // Runs, while the address is already #v=runs
  assert.equal(p.loc.hash, '#v=runs');
  assert.equal(app.className, 'app', 'a sidebar link');
  await open();
  await p.click(p.els.side, 'button'); // Costs
  assert.equal(app.className, 'app', 'a sidebar button');
  await open();
  await p.click(p.els.side, 'none');
  assert.equal(app.className, 'app open', 'a tap on nothing in the sidebar keeps it');
  await p.click(p.els.scrim, 'none');
  assert.equal(app.className, 'app', 'a tap outside');
  await open();
  p.win.keydown({ key: 'a' });
  assert.equal(app.className, 'app open');
  p.win.keydown({ key: 'Escape' });
  assert.equal(app.className, 'app', 'Escape');

  assert.match(file('board.html'), /<div id="scrim" class="scrim"><\/div>/);
  const css = file('board.css');
  const narrow = /@media \(max-width: 760px\) \{([\s\S]*?)\n\}/.exec(css)[1];
  assert.match(narrow, /\.app\.open \.scrim\s*\{[^}]*display:\s*block/);
  assert.match(css.replace(narrow, ''), /\.scrim\s*\{[^}]*display:\s*none/);
});

test('ui B-16 a board refetch keeps the panel\'s load error', () => {
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: async () => '', el });
  dr.open('r1');
  dr.fail('r1', 'not found');
  dr.note(''); // what every successful board fetch does, before the run is asked for again
  assert.ok(el.innerHTML.includes('Could not load this run: not found'));
  dr.show(detail());
  assert.ok(!el.innerHTML.includes('Could not load'), 'cleared by the run loading');
  dr.fail('r1', 'boom');
  dr.note('');
  assert.ok(el.innerHTML.includes('Could not load this run: boom') && el.innerHTML.includes('factory/r1'), 'the content stays');
});

test('ui B-12 columns and rails', () => {
  const columns = [col('triage', 'Triage'), col('implement', 'Implement', { count: 1 }), col('critique', 'Critique', { dimmed: true }), col('done', 'Done', { kind: 'done', role: '' })];
  const out = renderColumns(board({ columns, cards: [card()], hidden_done: 2 }));
  const section = (id) => new RegExp(`<section [^>]*data-col="${id}"[^>]*>`).exec(out)[0];
  assert.match(section('triage'), /data-rail="1"/);
  assert.ok(!section('triage').includes('title='));
  assert.ok(!section('implement').includes('data-rail'));
  assert.match(section('critique'), /class="col dimmed"[^>]*data-rail="1"[^>]*title="Skipped on every run"/);
  assert.ok(!section('done').includes('data-rail'), 'Done with older runs is not a rail');
  const css = file('board.css');
  assert.match(css, /\.col\s*\{[^}]*flex:\s*1 0 272px;[^}]*max-width:\s*360px/);
  assert.match(css, /\.col\[data-rail\]\s*\{[^}]*flex:\s*0 0 36px/);
  assert.match(css, /\.col\[data-rail\] h3\s*\{[^}]*writing-mode:\s*vertical-rl/);
  assert.match(css, /\.col\.dimmed\[data-rail\] h3\s*\{[^}]*line-through/);
  assert.match(css, /\.board\s*\{[^}]*overflow:\s*auto/);
});

test('ui B-13 card content and live line', () => {
  const out = html(card({ issue: 36, slices: 2, slice: 2, round: 2, revision: 1, active_ms: 60000, status_line: { text: 'Round 1 was rejected', from: 'verify.json' }, live: { text: 'implementer running', running: 1, stale: 0 } }));
  for (const s of ['#36', 'slice 2/2', 'round 2', 'revision 1', '1m 00s', 'implementer running']) assert.ok(out.includes(s), s);
  assert.match(out, /<button type="button" class="hit title" data-k="r-r1">Fix it<\/button>/);
  assert.equal(count(out, /<button/g), 1, 'one tab stop');
  assert.ok(!out.includes('tabindex'));
  assert.match(out, /<p class="sum" title="Round 1 was rejected · from verify\.json">Round 1 was rejected<\/p>/);
  assert.ok(!out.includes('>implement<'), 'no stage, branch or model chip on a card');
  assert.match(file('board.css'), /\.card \.sum\s*\{[^}]*white-space:\s*nowrap;[^}]*text-overflow:\s*ellipsis/);
  assert.match(file('board.css'), /\.irow \.sum\s*\{[^}]*-webkit-line-clamp:\s*2/);
  assert.ok(!/(^|\})\s*\.sum\s*\{[^}]*nowrap/m.test(file('board.css')), 'the one-line rule is for cards only');
  assert.match(file('board.css'), /\.hit::after\s*\{[^}]*inset:\s*0/);

  const states = [
    [card({ state: 'waiting', needs: { kind: 'gate', gate: 'spec' } }), 'Needs you', 'Approve the spec'],
    [card({ state: 'pr', needs: { kind: 'pr' } }), 'Needs your review', 'Review the pull request'],
    [card({ state: 'blocked', needs: { kind: 'blocked', reason: 'red <x>' } }), 'Stopped', 'Stopped'],
    [card({ state: 'failed', needs: { kind: 'blocked', reason: null } }), 'Stopped', 'Stopped'],
    [card({ live: { text: 'implementer running', running: 1, stale: 0 } }), 'Running', 'implementer running'],
    [card({ live: { text: 'verifier: no signal for 14 min', running: 0, stale: 1 } }), 'No signal', 'verifier: no signal for 14 min'],
    [card(), 'No agent running', 'No agent running'],
  ];
  const shapes = new Set();
  for (const [c, name, line] of states) {
    const one = html(c);
    assert.ok(one.includes(`aria-label="${name}"`), name);
    assert.match(one, new RegExp(`<span class="msg[^"]*">${line}</span>`), line);
    shapes.add(/<svg class="g [^]*?<\/title>([^]*?)<\/svg>/.exec(one)[1]);
  }
  const done = html(card({ state: 'done', status: 'done', column: 'done', status_line: { text: 'Merged', from: 'pr-body.md' }, live: { text: 'x' } }));
  assert.match(done, /<span class="msg">Done<\/span>/);
  assert.ok(!done.includes('Merged') && !done.includes('class="sum"'), 'says Done, no summary');
  assert.match(html(states[2][0]), /<p class="sum" title="red &lt;x&gt;">red &lt;x&gt;<\/p>/, 'the reason is in the detail row');
  shapes.add(/<svg class="g [^]*?<\/title>([^]*?)<\/svg>/.exec(done)?.[1] ?? '');
  assert.ok(done.includes('aria-label="Done"'));
  // Class names only choose the colour; the drawing itself must differ.
  assert.equal(new Set([...shapes].map((s) => s.replace(/ class="[^"]*"/g, ''))).size, 7, 'seven distinct shapes');

  assert.ok(renderColumns(board({ cards: [card()] }), { selected: 'r1' }).includes('class="card active sel"'));
  const css = file('board.css');
  for (const rule of css.match(/[^{}]*\{[^{}]*var\(--accent(-text)?\)[^{}]*\}/g)) {
    assert.ok(!/\.card\.(active|done|blocked|failed)/.test(rule), rule);
  }
});

test('ui B-14 checks and cost', () => {
  const chips = [{ slice: 1, round: 1, gate: { result: 'PASS' }, verifier: { result: 'REJECT' }, critic: { result: 'pending' } }];
  const out = html(card({ chips, cost: { usd: 0.1234, coverage: 'partial', as_of: '2026-11-03' }, cost_refresh: { state: 'failed', error: 'x' } }));
  for (const name of ['gate PASS', 'verifier REJECT', 'critic pending']) assert.ok(out.includes(`aria-label="${name}" title="${name}"`), name);
  const shapes = out.match(/<svg class="g g-(ok|rejected|wait)"[^]*?<\/svg>/g).map((s) => s.replace(/^<svg[^>]*>/, ''));
  assert.equal(new Set(shapes).size, 3);
  assert.ok(html(card({ chips: [{ ...chips[0], critic: { result: 'skipped' } }] })).includes('g-skip'));
  assert.match(out, /title="\$0\.1234 · estimate · prices as of 2026-11-03 · partial: some usage was not recorded">~\$0\.12\+<\/span>/);
  assert.ok(out.includes('partial') && out.includes('may be out of date') && />old<\/span>/.test(out));
  const unknown = html(card({ cost: { usd: null, coverage: 'none' } }));
  assert.ok(unknown.includes('aria-label="cost unknown" title="cost unknown">$–<') && !unknown.includes('$0'));
});

test('ui B-13 tidier card rows', () => {
  const at = '2026-12-15T12:00:00.000Z';
  const bare = html(card({ started: at, title: 'Redesign the dashboard around a live kanban board where the…' }));
  assert.match(bare, />Redesign the dashboard around a live kanban board where…<\/button>/, 'no half word');
  assert.match(html(card({ title: `${'x'.repeat(59)}…` })), />x{59}…<\/button>/, 'one long word is kept');
  assert.ok(bare.indexOf('class="line live') < bare.indexOf('class="hit title"'), 'state first');
  assert.match(bare, /<p class="sum" title="Nothing reported yet">Nothing reported yet<\/p>/);
  assert.match(bare, /<span class="ids">Started 15 Dec<\/span>/);

  const ids = html(card({ issue: 41, slices: 2, slice: 1, round: 2 }));
  assert.match(ids, /<span class="ids"><span>#41<\/span> · <span>slice 1\/2<\/span> · <span>round 2<\/span><\/span>/);

  const done = html(card({ state: 'done', status: 'done', column: 'done', started: at, issue: 9, slices: 7, slice: 7 }));
  assert.match(done, /<span class="ids">Started 15 Dec<\/span>/);
  assert.ok(!done.includes('slice') && !done.includes('#9'));

  const ask = html(card({ state: 'waiting', status: 'awaiting_human' }));
  assert.match(ask, /title="Answer the questions or resume in Claude Code"/);
  assert.match(ask, /<span class="msg">Answer or resume<\/span>/);

  const chips = [{ slice: 1, round: 1, gate: { result: 'PASS' }, verifier: { result: 'REJECT' }, critic: { result: 'skipped' } }];
  const checks = html(card({ chips }));
  assert.match(checks, /aria-label="gate PASS" title="gate PASS"><svg [^]*?<\/svg><\/span>/, 'a passed check is an icon only');
  assert.match(checks, /aria-label="verifier REJECT" title="verifier REJECT"><svg [^]*?<\/svg>Verifier<\/span>/);
  const skipped = [{ slice: 1, round: 1, gate: { result: 'pending' }, verifier: { result: 'pending' }, critic: { result: 'skipped' } }];
  assert.ok(!html(card({ chips: skipped })).includes('class="chk'), 'a skipped stage is not a result');

  const css = file('board.css');
  assert.match(css, /\.card:not\(\.older-run\) \.title\s*\{[^}]*-webkit-line-clamp:\s*2/);
  assert.match(css, /\.card\.done \.title\s*\{[^}]*var\(--text-2\)/);
});

test('ui B-15 address and title', async (t) => {
  const { parseAddress, formatAddress, tabTitle } = await import('../dashboard/shell.js');
  assert.equal(formatAddress({ project: APP, run: 'a b' }), `#p=${APP}&v=runs&run=a%20b`);
  assert.equal(formatAddress({ run: 'r1' }), '#v=runs&run=r1');
  assert.deepEqual(parseAddress(`#p=${APP}&v=runs&run=a%20b`), { view: 'runs', run: 'a b' });
  assert.equal(tabTitle('demo', 3), '(3) demo · Factory');
  assert.equal(tabTitle('demo', 0), 'demo · Factory');

  const p = await page(t, 'address', (url) => {
    if (url === '/api/board') return json(board({ cards: [card(), card({ id: 'w', state: 'waiting', needs: { kind: 'gate', gate: 'spec' } })] }));
    if (url === '/api/runs/r1') return json(detail());
    return json({});
  }, { hash: '#v=runs&run=r1' });
  assert.equal(p.doc.title, '(1) demo · Factory');
  assert.equal(p.drawer().hidden, false, 'a reload restores the open run');
  assert.ok(p.drawer().innerHTML.includes('factory/r1'));
  assert.ok(p.els.cols.innerHTML.includes('class="card active sel"'));
  await p.click(p.drawer(), '[data-close]', { close: '1' });
  assert.equal(p.loc.hash, '#v=runs');
  assert.ok(!p.els.cols.innerHTML.includes(' sel"'));
  await p.click(p.els.cols, 'article.card[data-run]', { run: 'r1' });
  assert.equal(p.loc.hash, '#v=runs&run=r1');
  await p.go('#v=runs'); // Back
  assert.equal(p.drawer().hidden, true);
  await p.go('#v=runs&run=r1'); // Forward
  assert.equal(p.drawer().hidden, false);
});

test('ui B-15 Back closes a run without rewriting history', async (t) => {
  const routes = (url) => (url.endsWith('/board') ? json(board({ cards: [card()] })) : url.endsWith('/runs/r1') ? json(detail()) : json({}));
  for (const [tag, mode, start] of [['back-empty', 'single', ''], ['back-project', 'central', `#p=${APP}`]]) {
    await t.test(tag, async (s) => {
      const p = await page(s, tag, routes, { hash: start, mode });
      await p.click(p.els.cols, 'article.card[data-run]', { run: 'r1' });
      const opened = p.loc.hash;
      assert.ok(opened.endsWith('v=runs&run=r1'), opened);
      await p.back();
      assert.equal(p.drawer().hidden, true);
      assert.deepEqual(p.history, [start, opened], 'Back adds nothing and Forward is kept');
      assert.equal(p.loc.hash, start);
    });
  }
  await t.test('an address without a view', async (s) => {
    const p = await page(s, 'back-noview', routes, { hash: '#run=r1' });
    assert.equal(p.drawer().hidden, false);
    assert.deepEqual(p.history, ['#run=r1'], 'following an address does not write it');
  });
});

test('ui B-15 a project switch retitles the tab before the board arrives', async (t) => {
  const p = await page(t, 'retitle', () => json({ error: 'boom' }, 500), { hash: `#p=${APP}`, mode: 'central' });
  assert.equal(p.doc.title, 'demo · Factory', 'named although the board failed');
  p.doc.title = '(3) other · Factory';
  await p.go('#all');
  await p.go(`#p=${APP}`);
  assert.equal(p.doc.title, 'demo · Factory');
});

test('ui B-16 odd addresses', async (t) => {
  const { parseAddress } = await import('../dashboard/shell.js');
  for (const hash of ['#v=costs', '#v=<x>', '#v=%E0%A4%A', '']) assert.equal(parseAddress(hash).view, 'runs', hash);
  for (const hash of ['#run=..', '#run=.', '#run=']) assert.equal(parseAddress(hash).run, null, hash);
  assert.equal(parseAddress('#run=%E0%A4%A').run, '%E0%A4%A', 'an undecodable id is taken as written');

  const p = await page(t, 'odd', (url) => (url === '/api/board' ? json(board({ cards: [card()] })) : json({ error: 'not <found>' }, 404)), { hash: '#v=nope&run=..%2F<x>' });
  assert.ok(p.urls.includes('/api/runs/..%2F%3Cx%3E'), p.urls.join(' '));
  const el = p.drawer();
  assert.ok(el.innerHTML.includes('Could not load this run: not &lt;found&gt;'), el.innerHTML);
  assert.ok(p.els.cols.innerHTML.includes('data-run="r1"'), 'the board works');
  await p.click(el, '[data-close]', { close: '1' });
  assert.equal(el.hidden, true);
});

test('ui B-17 page states', async (t) => {
  assert.match(file('board.html'), /Loading runs/);
  assert.ok(renderColumns(board()).includes('No runs yet. Start one from Claude Code with /factory:run.'));
  let token = true;
  const p = await page(t, 'states', (url) => {
    if (url !== '/api/board') return json({});
    return token ? json(board({ cards: [card()], unreadable: [{ id: 'bad', error: 'damaged' }] })) : json({ error: 'missing or wrong token' }, 401);
  });
  assert.ok(p.els.banner.innerHTML.includes('Could not read run bad: damaged'));
  p.stream().onerror();
  const at = new Date(NOW);
  const hhmm = [at.getHours(), at.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  assert.equal(p.els.stopped.textContent, `The dashboard server stopped. This is what it showed at ${hhmm}.`);
  assert.equal(p.els.stopped.hidden, false);
  p.stream().onopen();
  assert.equal(p.els.stopped.hidden, true);
  token = false;
  await p.live();
  assert.equal(p.els.error.textContent, 'This link is out of date. Open the address printed by the dashboard command.');
  assert.ok(p.els.cols.innerHTML.includes('data-run="r1"'), 'the last content stays');
});

test('ui B-18 focus survives redraw', () => {
  const focused = [];
  const node = (k) => ({ dataset: { k }, focus: () => focused.push(k) });
  const regions = { head: {}, banner: {}, needs: {}, cols: { querySelectorAll: () => [node('r-other'), node('r-r1')] } };
  paint(board({ cards: [card()] }), { apiBase: '/api', focused: 'r-r1' }, regions, 'BUTTON');
  assert.deepEqual(focused, ['r-r1']);
  paint(board(), { apiBase: '/api', focused: 'r-gone' }, regions, 'BUTTON');
  paint(board(), { apiBase: '/api' }, regions, 'BODY');
  assert.deepEqual(focused, ['r-r1'], 'focus is not moved elsewhere');
});

test('ui review: a short task ending in a newline is shown once', () => {
  assert.ok(!renderDrawer(detail({ task: 'Fix it\n' }), newUi()).includes('class="task"'));
});

test('ui review: the older runs are asked again when another run drops off the board', async (t) => {
  let hidden = 1;
  const old = (id) => ({ id, task: id, status: 'done', created: '2026-11-01T00:00:00.000Z', cost: null });
  const p = await page(t, 'older-again', (url) => {
    if (url === '/api/board') return json(board({ hidden_done: hidden }));
    if (url === '/api/runs') return json({ runs: hidden === 1 ? [old('a'), { ...old('b'), status: 'running' }] : [old('a'), old('b')] });
    return json({});
  });
  await p.click(p.els.cols, '[data-older]', { older: '1' });
  assert.ok(!p.els.cols.innerHTML.includes('data-run="b"'));
  hidden = 2;
  await p.live();
  assert.ok(p.els.cols.innerHTML.includes('data-run="b"'));
  await p.live();
  assert.equal(p.urls.filter((u) => u === '/api/runs').length, 2);
});
