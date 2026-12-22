import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAgents, agentWords, agentRows } from '../dashboard/agents.js';
import { renderDrawer, createDrawer, newUi } from '../dashboard/drawer.js';
import { renderMenu, parseAddress } from '../dashboard/shell.js';
import { buildAgents, buildCard } from '../dashboard/board-model.js';
import { inboxOrder, renderNeeds, renderColumns } from '../dashboard/board.js';
import { buildOverview, renderOverview } from '../dashboard/projects.js';

const DASH = fileURLToPath(new URL('../dashboard/', import.meta.url));
const NOW = '2026-12-15T12:00:00.000Z';
const APP = 'app-one-1a2b3c';
const API = `/api/p/${APP}`;
const BAD = '<img src=x onerror=alert(1)>"><script>\'&';
const file = (name) => fs.readFileSync(path.join(DASH, name), 'utf8');
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const sleep = (n) => new Promise((r) => setTimeout(r, n));
const count = (html, re) => (html.match(re) || []).length;
const wellFormed = (html) => { for (const tag of html.match(/<[^>]*>/g)) assert.match(tag, /^<\/?[a-z0-9]+(?: [\w:-]+(?:="[^"]*")?)*\s*\/?>$/, tag); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const at = (minutesAgo) => new Date(Date.parse(NOW) - minutesAgo * 60000).toISOString();

const card = (over = {}) => ({
  id: 'r1', title: 'Fix it', issue: null, column: 'implement', stage: 'implement', status: 'running', slice: 1, slices: 1, round: 1, revision: null,
  state: 'active', live: { text: null, running: 1, total: 1, stale: 0 }, chips: [], started: at(60), ended: null,
  needs: null, cost: null, cost_refresh: null, status_line: null, ...over,
});
const agent = (over = {}) => ({
  agent_id: 'a1', agent: 'factory-implementer', role: 'implementer', stage: 'implement', slice: 1, round: 1, state: 'running',
  started: at(10), ended: null, last_seen: at(1), ms: 540000, status: 'Edit lib/x.mjs', usd: 0.5, model_seen: 'claude-sonnet-5-5', ...over,
});
const detail = (id = 'r1', agents = [agent()], over = {}) => ({
  id, task: 'Fix it', status: 'running', branch: `factory/${id}`, slice: 1, slices: 1, stages: [], gates: [], verdicts: [], history: [], events: [], artifacts: [], cost: null,
  board: { card: card({ id }), rounds: [], agents, economics: {} }, ...over,
});
const board = (cards = [], over = {}) => ({
  repo: 'demo', error: null, server_now: NOW, review_queue_max: 3, columns: [{ id: 'implement', label: 'Implement', stages: ['implement'], model: 'sonnet', count: cards.length }],
  cards, unreadable: [], hidden_done: 0, ...over,
});
const view = (cards, runs = {}) => renderAgents(board(cards), { runs: new Map(Object.entries(runs)), now: Date.parse(NOW) });
const rows = (agents, over = {}) => agentRows(detail('r1', agents, over), { columns: board().columns, card: card(), now: Date.parse(NOW) });
const row = (html, id) => new RegExp(`<li class="arow[^"]*" data-agent="${id}"[^>]*>[^]*?</li>`).exec(html)[0];
const attr = (html, cls, name) => Number(new RegExp(`class="${cls}"[^>]*? ${name}="([\\d.]+)%"`).exec(html)[1]);

/** board.js over a fake document. `routes(url)` answers every API request. */
async function page(t, tag, routes, { hash = '#v=agents', mode = 'single' } = {}) {
  const els = {};
  const made = [];
  const make = (id) => {
    const on = {};
    const el = {
      id, on, innerHTML: '', textContent: '', hidden: false, className: '', dataset: {}, value: '', scrollTop: 0,
      addEventListener: (name, fn) => { (on[name] ||= []).push(fn); }, removeEventListener() {}, setAttribute() {}, append() {}, remove() {}, focus() {},
    };
    return el;
  };
  const win = { on: {}, addEventListener: (name, fn) => { (win.on[name] ||= []).push(fn); } };
  const history = [hash];
  let now = 0;
  const loc = { search: '?t=tok', get hash() { return history[now]; }, set hash(v) { if (v !== history[now]) history.splice(++now, history.length, v); } };
  const saved = {};
  const put = (name, value) => { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  const doc = { title: '', getElementById: (id) => (els[id] ??= make(id)), createElement: () => { const el = make('new'); made.push(el); return el; }, body: { append() {} }, querySelectorAll: () => [], activeElement: null };
  const urls = [];
  const sent = []; // when each request was made
  let stream = null;
  let tick = null;
  put('document', doc);
  put('location', loc);
  put('window', win);
  put('EventSource', class { constructor() { stream = this; this.on = {}; } addEventListener(name, fn) { this.on[name] = fn; } close() {} });
  put('setInterval', (fn, every) => { if (every === 1000) tick = fn; return 0; });
  put('clearInterval', () => {});
  put('fetch', async (url) => {
    if (url === '/api/projects') return json({ mode, server_now: NOW, projects: [{ id: APP, name: 'demo', available: true }] });
    urls.push(url);
    sent.push(Date.now());
    return routes(url);
  });
  t.after(async () => {
    await sleep(1100); // a trailing refetch of this page must not reach the next one's fetch
    for (const [name, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, name, d); else delete globalThis[name]; }
  });
  await import(`../dashboard/board.js?agents-${tag}`);
  await flush();
  const click = async (el, selector, dataset = {}, extra = {}) => {
    const node = { dataset };
    const target = { dataset, matches: () => false, closest: (s) => (s.split(',').includes(selector) ? node : null) };
    for (const fn of el.on.click || []) fn({ target, ...extra });
    await flush();
  };
  return {
    els, doc, loc, urls, sent, click, history, win,
    stream: () => stream,
    tick: async () => { tick(); await flush(); },
    panel: () => made.at(-1),
    go: async (next) => { loc.hash = next; for (const fn of win.on.hashchange) fn(); await flush(); },
    live: async () => { stream.onmessage({ data: 'changed' }); await sleep(1100); await flush(); },
  };
}

const runsOf = (urls) => urls.filter((u) => /\/runs\/[^/]+$/.test(u));

test('ui review: only the page header rule styles a bar, not a lane bar', () => {
  const selectors = [...file('board.css').replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
  const lane = selectors.filter((s) => /(^|[\s>+~])\.(bar|run|quiet|done)(?![\w-])[^\s>+~]*(\s+h1)?$/.test(s) && !s.startsWith('.lane '));
  assert.deepEqual(lane, []);
  assert.match(file('board.css'), /header\.bar\s*\{[^}]*height:\s*44px/);
});

test('ui review: an agent started again is working again', () => {
  const hook = (type, ts, data) => ({ type: `hook.${type}`, ts, agent: 'factory-implementer', agent_id: 'a1', data });
  const events = [
    { type: 'hook.PreToolUse', ts: at(30), data: { tool: 'Agent', description: 'Build it' } },
    hook('SubagentStart', at(30)), hook('PreToolUse', at(29), { tool: 'Bash' }), hook('SubagentStop', at(20)),
    hook('SubagentStart', at(2)),
  ];
  const build = (list) => buildAgents(list, { status: 'running', now: new Date(NOW) })[0];
  const a = build(events);
  assert.deepEqual([a.state, a.ended, a.started, a.ms, a.status], ['running', null, at(2), 0, 'Build it']);
  const stopped = build([...events, hook('SubagentStop', at(1))]);
  assert.deepEqual([stopped.state, stopped.ended, stopped.ms], ['done', at(1), 60000]);
});

test('ui review: an agent resumed in a later stage is counted on the card', () => {
  const hook = (type, ts, id, name) => ({ type: `hook.${type}`, ts, agent: `factory-${name}`, agent_id: id });
  const stage = (ts, id) => ({ type: 'stage.start', ts, stage: id });
  const events = [
    stage(at(60), 'implement'), hook('SubagentStart', at(59), 'i', 'implementer'), hook('SubagentStop', at(40), 'i', 'implementer'),
    stage(at(39), 'verify'), hook('SubagentStart', at(38), 'v', 'verifier'), hook('SubagentStop', at(30), 'v', 'verifier'),
    hook('SubagentStart', at(2), 'i', 'implementer'),
  ];
  const run = { id: 'r1', task: 'Fix it', status: 'running', created: at(60), stages: [{ id: 'implement', status: 'ok' }, { id: 'verify', status: 'running' }] };
  const live = (list, now = NOW) => buildCard({ run, events: list, columns: board().columns }, new Date(now)).live;
  assert.deepEqual(live(events), { text: 'implementer running', running: 1, total: 1, stale: 0, mode: 'agents' });
  assert.deepEqual(live(events, at(-15)), { text: 'implementer: no signal for 17 min', running: 0, total: 1, stale: 1, mode: 'agents' });
  const both = live([...events, hook('SubagentStart', at(1), 'w', 'verifier')]);
  assert.deepEqual([both.running, both.total, both.text], [2, 3, 'implementer + 2 verifiers, 2 running']);
});

test('ui review: a waiting run with nothing to approve is in Inbox and its count', () => {
  const asked = card({ id: 'q1', title: BAD, status: 'awaiting_human', state: 'waiting', live: { text: null, running: 0, stale: 0 } });
  const b = board([asked]);
  const words = 'Answer the questions or resume in Claude Code';
  assert.deepEqual(inboxOrder(b.cards).map((c) => c.id), ['q1']);
  const list = renderNeeds(b);
  for (const s of ['Needs you (1)', 'data-need="q1"', words]) assert.ok(list.includes(s), s);
  assert.ok(!list.includes('<img') && !list.includes('data-act'));
  assert.ok(renderColumns(b, {}).includes(words), 'the card says it too');
  assert.match(renderMenu({ cards: b.cards }), /Inbox<span class="n">1<\/span>/);
  const d = detail('q1', [], { status: 'awaiting_human', board: { card: asked, rounds: [], agents: [], economics: {} } });
  const panel = renderDrawer(d, newUi());
  assert.match(panel, new RegExp(`<div class="decide"><p>${words}`));
  assert.ok(!panel.includes('data-act'));
  assert.match(renderDrawer(d, { ...newUi(), decided: { key: 'spec/t1', text: 'Approved.' } }), /role="status">Approved\./);
  const over = buildOverview([{ id: APP, name: 'demo' }], { [APP]: b }, Date.parse(NOW));
  assert.equal(over.needs.length, 1);
  assert.ok(renderOverview(over).includes(`<span class="what">${words}</span>`), 'not red');
});

test('ui review: the tab title counts a waiting run with nothing to approve', async (t) => {
  const p = await page(t, 'asked', (url) => (url === '/api/board' ? json(board([card({ status: 'awaiting_human', state: 'waiting' })])) : json(detail())));
  assert.ok(p.doc.title.startsWith('(1) '), p.doc.title);
});

test('ui B-28 agents view', async (t) => {
  const cards = [
    card({ id: 'old', title: 'Older', issue: 3, started: at(300), live: { running: 0, stale: 1 } }),
    card({ id: 'new', title: 'Newer', started: at(20), live: { running: 2, stale: 0 } }),
    card({ id: 'mid', title: 'Middle', started: at(100), live: { running: 1, stale: 0 } }),
    card({ id: 'done', status: 'done', state: 'done', live: { running: 0, stale: 0 } }),
  ];
  const agents = [
    agent({ agent_id: 'p2', role: 'proposer', started: at(8), usd: null }),
    agent({ agent_id: 'p1', role: 'proposer', started: at(9) }),
    agent({ agent_id: 's1', role: 'specifier', state: 'done', ended: at(30), started: at(40) }),
  ];
  const html = view(cards, { new: { detail: detail('new', agents) } });
  wellFormed(html);
  for (const s of ['<b>3</b> working', '<b>1</b> quiet for over 10 min', '<b>3</b> runs in progress']) assert.ok(html.includes(s), s);
  assert.deepEqual([...html.matchAll(/data-open="(\w+)"/g)].map((m) => m[1]), ['old', 'new', 'mid'], 'quiet first, then newest');
  assert.match(html, /<button type="button" class="hit" data-open="old" data-k="r-old">Older<\/button>/);
  for (const [id, name] of [['p1', 'Proposer 1'], ['p2', 'Proposer 2'], ['s1', 'Specifier']]) assert.ok(row(html, id).includes(`>${name}</button>`), name);
  assert.match(row(html, 'p1'), /data-run="new"/);
  assert.match(row(html, 'p1'), /title="\$0\.5000">~\$0\.50</);
  assert.ok(row(html, 'p2').includes('cost unknown'));
  for (const s of ['1m ago', '9m 00s', 'aria-label="Running"']) assert.ok(row(html, 'p1').includes(s), s);
  assert.ok(row(html, 's1').includes('aria-label="Finished"') && row(html, 's1').includes('>Finished<'));

  const menu = renderMenu({ cards, view: 'agents' });
  assert.match(menu, /<a class="item on" data-k="v-agents" aria-current="page" href="#v=agents">[^]*?Agents<span class="n">4<\/span><\/a>/);
  assert.ok(menu.indexOf('v-inbox') < menu.indexOf('v-agents') && menu.indexOf('v-agents') < menu.indexOf('v-runs'));
  assert.equal(parseAddress('#v=agents').view, 'agents');

  const p = await page(t, 'open', (url) => {
    if (url === '/api/board') return json(board([card()]));
    if (url.endsWith('/agents/a1')) return json({ agent: 'factory-implementer', unavailable: [] });
    return json(detail());
  });
  assert.equal(p.els.title.textContent, 'Agents');
  assert.equal(p.els.cols.className, 'board agents');
  assert.ok(p.els.cols.innerHTML.includes('data-agent="a1"'), p.els.cols.innerHTML);
  let back = [];
  p.els.cols.querySelectorAll = () => ['r-r1', 'a-r1-a1'].map((k) => ({ dataset: { k }, focus: () => back.push(k) }));
  await p.click(p.els.cols, 'li[data-agent]', { run: 'r1', agent: 'a1' });
  assert.equal(p.loc.hash, '#v=agents&run=r1');
  assert.ok(p.urls.includes('/api/runs/r1/agents/a1'), p.urls.join(' '));
  assert.ok(p.panel().innerHTML.includes('data-back'));
  back = [];
  await p.click(p.panel(), '[data-close]', { close: '1' });
  assert.deepEqual(back, ['a-r1-a1'], 'focus returns to the row');
  await p.click(p.els.cols, '[data-open]', { open: 'r1' });
  assert.equal(p.panel().hidden, false);
  assert.ok(p.panel().innerHTML.includes('factory/r1') && !p.panel().innerHTML.includes('data-back'), 'the run, not an agent');
  await p.click(p.els.menu, 'a', { k: 'v-agents' });
  assert.equal(p.panel().hidden, true, 'the Agents link closes the panel');
  assert.equal(p.loc.hash, '#v=agents');
});

test('ui B-29 plain words', () => {
  const now = Date.parse(NOW);
  const say = (role, over = {}, slices = 1) => agentWords(agent({ role, ...over }), slices, now);
  assert.equal(say('triager'), 'Sorting the task');
  assert.equal(say('architect'), 'Choosing an approach');
  assert.equal(say('proposer'), 'Arguing for one approach');
  assert.equal(say('specifier'), 'Writing the spec');
  assert.equal(say('implementer'), 'Building');
  assert.equal(say('implementer', { slice: 2 }, 3), 'Building slice 2 of 3');
  assert.equal(say('implementer', { round: 2 }, 3), 'Fixing what was rejected');
  assert.equal(say('implementer', { stage: 'revise', round: 2 }), 'Making the changes you asked for');
  assert.equal(say('verifier'), 'Checking the work');
  assert.equal(say('critic'), 'Second review');
  assert.equal(say('scribe', { stage: 'spec' }), 'Spec');
  assert.equal(say('constructor', { stage: 'spec' }), 'Spec');
  assert.equal(say('critic', { state: 'stale', last_seen: at(14) }), 'No signal for 14 min');
  assert.equal(say('critic', { state: 'done' }), 'Finished');
  const html = rows([agent()]);
  assert.ok(!html.includes('Edit') && !html.includes('lib/x.mjs'), 'no tool or file');
});

test('ui B-30 lanes', () => {
  const events = [1, 2].map((m) => ({ ts: at(m), type: 'hook.PreToolUse', agent_id: 'run' }))
    .concat({ ts: at(3), type: 'hook.PostToolUse', agent_id: 'run' }, { ts: at(3), type: 'hook.PreToolUse', agent_id: 'gone' });
  const html = rows([
    agent({ agent_id: 'fin', state: 'done', started: at(30), ended: at(25) }),
    agent({ agent_id: 'run', started: at(24) }),
    agent({ agent_id: 'hush', state: 'stale', started: at(24), last_seen: at(12) }),
  ], { events });
  wellFormed(html);
  assert.ok(!/\sstyle=/.test(html));
  const fin = row(html, 'fin');
  assert.equal(attr(fin, 'bar done', 'x'), 0);
  assert.ok(attr(fin, 'bar done', 'width') < 20 && !fin.includes('silent'));
  const run = row(html, 'run');
  assert.ok(Math.abs(attr(run, 'bar run', 'x') + attr(run, 'bar run', 'width') - 100) < 0.1, 'reaches now');
  assert.equal(count(run, /class="notch"/g), 2);
  assert.equal(count(html, /class="notch"/g), 2);
  assert.ok(run.includes('<title>Only the last 300 events of a run have notches</title>'));
  const hush = row(html, 'hush');
  assert.ok(Math.abs(attr(hush, 'bar quiet', 'x') + attr(hush, 'bar quiet', 'width') - 60) < 0.1, 'stops at the last signal');
  assert.match(hush, /<line class="silent" x1="60%" x2="100%"[^>]*stroke-dasharray=/);
  assert.ok(hush.includes('aria-label="No signal"'));
  const css = file('board.css');
  assert.match(css, /\.lane \.done\s*\{[^}]*var\(--border-2\)/);
  assert.match(css, /\.lane \.run\s*\{[^}]*var\(--text-2\)/);
  const narrow = /@media \(max-width: 760px\) \{([\s\S]*?)\n\}/.exec(css)[1];
  assert.match(narrow, /\.arow \.lanebox[^{]*\{[^}]*display:\s*none/);
  assert.match(/@media \(pointer: coarse\) \{([\s\S]*?)\n\}/.exec(css)[1], /\.arow[^{]*\{[^}]*min-height:\s*44px/);
});

test('ui B-31 lane limits', async (t) => {
  const none = rows([agent({ agent_id: 'x', started: null, state: 'unknown' })]);
  assert.ok(row(none, 'x').includes('Start not recorded') && !row(none, 'x').includes('class="bar'));

  const paused = rows([agent({ agent_id: 'n', state: 'done', started: at(500), ended: at(490) }), agent({ agent_id: 'm', started: at(10) })]);
  assert.ok(paused.includes('>8h pause</text>'), paused);
  assert.ok(attr(row(paused, 'n'), 'bar done', 'width') > 40, 'the pause does not flatten the bars');
  assert.ok(!rows([agent({ state: 'done', started: at(30), ended: at(20) }), agent({ agent_id: 'b', started: at(10) })]).includes('pause'), '10 minutes is no pause');

  const bare = (live) => view([card({ live })], { r1: { detail: detail('r1', []) } });
  assert.ok(bare({ text: 'implement · last activity 3 min ago', running: 0, stale: 0 }).includes('implement · last activity 3 min ago'));
  assert.ok(bare({ running: 0, stale: 0 }).includes('No agent running'));

  const many = (n) => Array.from({ length: n }, (_, i) => card({ id: `r${i}`, started: at(i + 1) }));
  assert.ok(view(many(8)).includes('2 more running runs not shown'));
  assert.ok(view(many(7)).includes('1 more running run not shown'));
  const p = await page(t, 'eight', (url) => (url === '/api/board' ? json(board(many(8))) : json(detail(url.split('/').at(-1)))));
  assert.deepEqual(runsOf(p.urls), [0, 1, 2, 3, 4, 5].map((i) => `/api/runs/r${i}`));

  await t.test('nothing runs', async (s) => {
    const q = await page(s, 'idle', () => json(board([card({ status: 'done', state: 'done', live: { running: 0, stale: 0 } })])));
    assert.ok(q.els.cols.innerHTML.includes('No agents working') && q.els.cols.innerHTML.includes('Agents appear here while a run is in progress.'));
    assert.deepEqual(q.urls, ['/api/board']);
  });
});

test('ui B-32 failures and escaping', async (t) => {
  const hostile = detail('h', [agent({ agent_id: BAD, role: BAD, stage: BAD, model_seen: BAD })]);
  const cards = [card({ id: 'bad', title: 'Broken' }), card({ id: 'h', title: BAD, issue: BAD, live: { running: 1, stale: 0, text: BAD } })];
  const html = view(cards, { bad: { error: BAD }, h: { detail: hostile } });
  wellFormed(html);
  assert.ok(!/<img|<script/i.test(html));
  assert.ok(html.includes('Could not load this run: &lt;img') && html.includes('data-run="h"'));

  const p = await page(t, 'boom', (url) => {
    if (url === `${API}/board`) return json(board([card({ id: 'bad' }), card({ id: 'ok' })]));
    return url === `${API}/runs/bad` ? json({ error: 'boom' }, 500) : json(detail('ok'));
  }, { hash: `#p=${APP}&v=agents`, mode: 'central' });
  assert.ok(p.els.cols.innerHTML.includes('Could not load this run: boom'), p.els.cols.innerHTML);
  assert.ok(p.els.cols.innerHTML.includes('data-agent="a1"'), 'the others show');
  for (const u of p.urls) assert.ok(u.startsWith(`${API}/`), u);
});

test('ui B-33 panel lanes', async () => {
  const d = detail('r1', [agent({ model_seen: 'claude-opus-5-5' })]);
  const html = renderDrawer(d, newUi({ columns: board().columns, now: Date.parse(NOW) }));
  wellFormed(html);
  assert.ok(!html.includes('<table'), 'no table');
  assert.match(row(html, 'a1'), /title="model claude-opus-5-5 · differs from configured \(sonnet\)"/);
  assert.ok(row(html, 'a1').includes('class="bar run"'));
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: async () => ({ agent: 'x', unavailable: [] }), el });
  dr.open('r1');
  dr.show(d);
  dr.click({ agent: 'a1' });
  await flush();
  assert.ok(el.innerHTML.includes('data-back') && !el.innerHTML.includes('data-agent='));
  dr.click({ back: '1' });
  assert.ok(el.innerHTML.includes('data-agent="a1"'));
});

/** A drawer on an open agent, whose agent requests are answered by hand. */
function watched() {
  const asked = [];
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const api = (url) => new Promise((resolve, reject) => asked.push({ url, resolve, reject }));
  const dr = createDrawer({ apiBase: '/api', api, el, now: () => Date.parse(NOW) });
  const answer = async (i, report) => { asked[i].resolve({ agent: 'x', report: { text: report }, unavailable: [] }); await flush(); };
  const show = (over) => dr.show(detail('r1', [agent(over)]));
  return { dr, el, asked, answer, show };
}

test('ui B-34 open agent refreshes', async () => {
  const w = watched();
  w.dr.open('r1');
  w.show();
  w.dr.click({ agent: 'a1' });
  await w.answer(0, 'first');
  w.dr.click({ sec: 'did' });
  w.el.scrollTop = 90;
  w.show();
  w.show({ status: 'x', agent: 'renamed' });
  assert.equal(w.asked.length, 2, 'status changed');
  await w.answer(1, 'second');
  for (const [i, change] of [{ state: 'stale' }, { last_seen: at(0) }, { ended: NOW }, { ms: 1 }, { usd: 2 }, { model_seen: 'm' }].entries()) {
    w.show();
    if (w.asked.length > 2 + i * 2) await w.answer(w.asked.length - 1, 'second');
    const before = w.asked.length;
    w.show(change);
    assert.equal(w.asked.length, before + 1, JSON.stringify(change));
    assert.ok(w.el.innerHTML.includes('second') && !w.el.innerHTML.includes('Loading'), 'the old content while it loads');
    await w.answer(before, 'second');
  }
  const n = w.asked.length;
  w.show({ model_seen: 'm' });
  assert.equal(w.asked.length, n, 'no change, no request');
  w.show();
  await w.answer(n, 'third');
  assert.ok(w.el.innerHTML.includes('third'));
  assert.match(w.el.innerHTML, /<details open><summary data-sec="did">/);
  assert.equal(w.el.scrollTop, 90);
});

test('ui B-35 failed and late refreshes', async () => {
  const w = watched();
  w.dr.open('r1');
  w.show();
  w.dr.click({ agent: 'a1' });
  await w.answer(0, 'first');
  w.show({ ms: 1 });
  w.asked[1].reject(new Error('boom <x>'));
  await flush();
  assert.ok(w.el.innerHTML.includes('Could not refresh this agent: boom &lt;x&gt;') && w.el.innerHTML.includes('first'));
  w.show({ ms: 2 });
  assert.ok(w.el.innerHTML.includes('Could not refresh'), 'until a success');
  w.show({ ms: 3 });
  w.show({ ms: 4 });
  assert.equal(w.asked.length, 3, 'one in flight');
  await w.answer(2, 'second');
  assert.ok(!w.el.innerHTML.includes('Could not refresh'));
  assert.equal(w.asked.length, 4, 'one more after it');
  await w.answer(3, 'third');
  assert.equal(w.asked.length, 4);

  for (const leave of [(d) => d.click({ back: '1' }), (d) => d.click({ agent: 'a2' }), (d) => d.click({ close: '1' })]) {
    const x = watched();
    x.dr.open('r1');
    x.show();
    x.dr.click({ agent: 'a1' });
    await x.answer(0, 'first');
    x.show({ ms: 1 });
    x.show({ ms: 2 });
    leave(x.dr);
    const [n, html] = [x.asked.length, x.el.innerHTML];
    await x.answer(1, 'LATE');
    assert.equal(x.asked.length, n, 'the queued one is not sent');
    assert.equal(x.el.innerHTML, html);
  }
});

test('ui B-36 updates and stop', async (t) => {
  let hold = null;
  let release;
  const p = await page(t, 'updates', async (url) => {
    if (url === '/api/board') return json(board([card()]));
    await hold;
    return json(detail('r1', [agent({ agent_id: hold ? 'late' : 'a1' })]));
  });
  assert.deepEqual(p.urls, ['/api/board', '/api/runs/r1']);
  await p.live();
  assert.equal(runsOf(p.urls).length, 2);
  await p.click(p.els.cols, '[data-open]', { open: 'r1' });
  await sleep(1100);
  assert.equal(runsOf(p.urls).length, 3, 'the open run is one of the shown ones: asked once');
  await p.click(p.panel(), '[data-close]', { close: '1' });

  hold = new Promise((r) => { release = r; });
  await p.live();
  const n = runsOf(p.urls).length;
  await p.go('#v=runs');
  const html = p.els.cols.innerHTML;
  release();
  await flush();
  assert.equal(p.els.cols.innerHTML, html, 'the late answer draws nothing');
  await p.live();
  assert.equal(runsOf(p.urls).length, n, 'no more run requests');
  await p.go('#v=agents');
  await sleep(1100);
  assert.equal(runsOf(p.urls).length, n + 1, 'asked again on return');
});

test('ui B-36 a silent agent: the view ages by itself and asks again every 30 seconds', async (t) => {
  const real = Date.now;
  let skew = 0;
  Date.now = () => real() + skew;
  t.after(() => { Date.now = real; });
  let state = 'running';
  let status = 'running';
  const seen = new Date(Date.parse(NOW) - 5000).toISOString();
  const p = await page(t, 'silent', (url) => {
    if (url === '/api/board') {
      const live = { running: state === 'running' ? 1 : 0, stale: state === 'stale' ? 1 : 0 };
      return json(board([card({ status, live })], { server_now: new Date(Date.parse(NOW) + skew).toISOString() }));
    }
    return json(detail('r1', [agent({ state, last_seen: seen })]));
  });
  const view = () => p.els.cols.innerHTML;
  assert.ok(view().includes('>5s ago<'), view());
  skew = 3000;
  await p.tick();
  assert.ok(view().includes('>8s ago<'), 'ages advance locally');
  assert.equal(p.urls.length, 2, 'without a request');
  state = 'stale';
  skew = 31000;
  await p.tick();
  assert.equal(p.urls.length, 4, 'the board and the run again');
  assert.ok(view().includes('aria-label="No signal"') && view().includes('<b>1</b> quiet'), view());
  skew = 32000;
  await p.tick();
  assert.equal(p.urls.length, 4, 'not before another 30 seconds');

  // Disconnected, what is shown stays as it was.
  p.stream().onerror();
  const frozen = view();
  skew = 40000;
  await p.tick();
  assert.equal(view(), frozen);
  p.stream().onopen();
  await sleep(20);
  await flush();

  await p.go('#v=runs');
  await sleep(1100);
  const n = p.urls.length;
  skew = 200000;
  await p.tick();
  assert.equal(p.urls.length, n, 'no timer on other views');

  status = 'done';
  await p.go('#v=agents');
  await sleep(1100);
  await flush();
  const m = p.urls.length;
  skew = 400000;
  await p.tick();
  assert.equal(p.urls.length, m, 'nothing running');
});

test('ui B-36 cost events, spacing and leaving the project', async (t) => {
  let hold = null;
  let release;
  const p = await page(t, 'leave', async (url) => {
    if (url.endsWith('/board')) return json(board([card()]));
    if (url.endsWith('/economics')) return json({ runs: [] });
    await hold;
    return json(detail('r1', [agent({ agent_id: hold ? 'late' : 'a1' })]));
  }, { hash: `#p=${APP}&v=agents`, mode: 'central' });
  const boards = () => p.urls.flatMap((u, i) => (u === `${API}/board` ? [p.sent[i]] : []));
  const first = p.stream();
  first.on.cost({ data: JSON.stringify({ project: APP }) });
  first.on.cost({ data: JSON.stringify({ project: APP }) });
  await sleep(1100);
  await flush();
  assert.equal(boards().length, 2, 'one refetch for both');
  assert.ok(boards()[1] - boards()[0] >= 990, `${boards()[1] - boards()[0]}`);
  assert.equal(runsOf(p.urls).length, 2);

  hold = new Promise((r) => { release = r; });
  first.on.cost({ data: JSON.stringify({ project: APP }) });
  await sleep(1100);
  await flush();
  const n = runsOf(p.urls).length;
  await p.go('#all');
  const html = p.els.cols.innerHTML;
  release();
  await flush();
  assert.equal(p.els.cols.innerHTML, html, 'the late answer draws nothing');
  first.onmessage({ data: 'changed' });
  first.on.cost({ data: JSON.stringify({ project: APP }) });
  await sleep(1100);
  assert.equal(runsOf(p.urls).length, n, 'no more run requests');
});

test('ui B-28 one run in progress', () => {
  assert.ok(view([card()]).includes('<b>1</b> run in progress'));
});

test('ui B-31 a break at the end keeps its label off "now"', () => {
  const texts = (html) => [...html.matchAll(/<text x="([\d.]+)%?" y="14" text-anchor="(\w+)">([^<]*)<\/text>/g)].map((m) => ({ x: Number(m[1]), anchor: m[2], label: m[3] }));
  // The only agent went quiet: the break ends the lane.
  const end = texts(rows([agent({ state: 'stale', started: at(60), last_seen: at(14) })]));
  assert.deepEqual(end.map((x) => x.label), ['1h ago', '14m pause', 'now']);
  assert.deepEqual([end[1].anchor, end[1].x <= 88, end[2].anchor, end[2].x], ['end', true, 'end', 100]);
  // Work resumed seconds ago: the break nearly ends the lane.
  const near = texts(rows([agent({ state: 'done', started: at(600), ended: at(500) }), agent({ agent_id: 'b', started: at(0.05) })]));
  assert.deepEqual([near[1].anchor, near[1].x <= 88], ['end', true]);
  // And one right after the start keeps off the first label.
  const start = texts(rows([agent({ state: 'done', started: at(600), ended: at(599.9) }), agent({ agent_id: 'b', started: at(60) })]));
  assert.deepEqual([start[1].anchor, start[1].x >= 24], ['start', true]);
});

test('ui B-36 the local update changes text and attributes in place', async () => {
  const { morph } = await import('../dashboard/board.js');
  const text = (nodeValue) => ({ nodeType: 3, nodeName: '#text', nodeValue, childNodes: [] });
  const elem = (nodeName, attrs, ...childNodes) => {
    const map = new Map(Object.entries(attrs));
    return {
      nodeType: 1, nodeName, childNodes, map, get attributes() { return [...map].map(([name, value]) => ({ name, value })); },
      getAttribute: (k) => map.get(k) ?? null, hasAttribute: (k) => map.has(k), setAttribute: (k, v) => map.set(k, v), removeAttribute: (k) => map.delete(k),
    };
  };
  const age = text('5s ago');
  const bar = elem('rect', { width: '10%', title: 'x' });
  const from = elem('div', {}, elem('span', {}, age), bar);
  assert.equal(morph(from, elem('div', {}, elem('span', {}, text('8s ago')), elem('rect', { width: '12%' }))), true);
  assert.deepEqual([age.nodeValue, [...bar.map]], ['8s ago', [['width', '12%']]]);
  assert.equal(from.childNodes[1], bar, 'the same node');
  assert.equal(morph(from, elem('div', {}, elem('span', {}))), false, 'another shape is redrawn whole');
});

test('ui B-33 a redraw behind the panel does not take its focus', async (t) => {
  const real = Date.now;
  let skew = 0;
  Date.now = () => real() + skew;
  t.after(() => { Date.now = real; });
  const p = await page(t, 'steal', (url) => (url === '/api/board' ? json(board([card()])) : json(detail())));
  await p.click(p.els.cols, 'li[data-agent]', { run: 'r1', agent: 'a1' });
  const row = { dataset: { k: 'a-r1-a1' } };
  let moved = 0;
  p.doc.activeElement = row; // the same row, in the panel
  p.els.cols.contains = (node) => node !== row;
  p.els.cols.querySelectorAll = () => [{ dataset: { k: 'a-r1-a1' }, focus: () => moved++ }];
  await p.live();
  skew = 2000;
  await p.tick();
  assert.equal(moved, 0, 'the view behind does not hold the focus');
  p.els.cols.contains = () => true;
  await p.live();
  skew = 5000;
  await p.tick();
  assert.ok(moved >= 2, 'and gives it back when it does');
});

test('ui B-33 an answer waits while the pointer is down', async (t) => {
  let title = 'before';
  let live = 1;
  const p = await page(t, 'pressed', (url) => {
    if (url === '/api/board') return json(board([card({ title, live: { running: live, stale: 0 } })]));
    return json(detail('r1', [agent()], { branch: title }));
  });
  await p.click(p.els.cols, '[data-open]', { open: 'r1' });
  await sleep(1100);
  for (const fn of p.win.on.pointerdown) fn();
  const shown = () => [p.els.cols.innerHTML, p.panel().innerHTML, p.els.menu.innerHTML];
  const held = shown();
  [title, live] = ['after', 2];
  await p.live();
  assert.deepEqual(shown(), held);
  for (const fn of p.win.on.pointerup) fn();
  await sleep(20);
  assert.ok(p.els.cols.innerHTML.includes('after') && p.panel().innerHTML.includes('after'));
  assert.ok(p.els.menu.innerHTML.includes('Agents<span class="n">2</span>'));
});

test('ui B-31 pause labels never overprint', () => {
  // At least this much of a lane per character, so labels placed by it fit any lane of 180px or more.
  const CHAR = (100 * 6) / 180;
  const spans = (html) => [...html.matchAll(/<text(?: class="\w+")? x="([\d.]+)%?" y="14" text-anchor="(\w+)">([^<]*)<\/text>/g)].map(([, x, anchor, label]) => {
    const width = label.length * CHAR;
    const left = Number(x) - { start: 0, middle: width / 2, end: width }[anchor];
    return { left, right: left + width, label };
  });
  const done = (id, from, to) => agent({ agent_id: id, state: 'done', started: at(from), ended: at(to) });
  const cases = {
    early: [done('a', 2000, 1999.9), done('b', 1900, 1899.9), agent({ agent_id: 'c', started: at(600) })],
    late: [done('a', 2000, 1000), done('b', 500, 499.9), agent({ agent_id: 'c', started: at(0.05) })],
    adjacent: [done('a', 3000, 2500), done('b', 2000, 1999.9), agent({ agent_id: 'c', started: at(1400) })],
  };
  for (const [name, agents] of Object.entries(cases)) {
    const html = rows(agents);
    const labels = spans(html);
    assert.ok(labels.length >= 3, `${name}: a pause is still labelled ${JSON.stringify(labels)}`);
    assert.equal(labels.at(-1).label, 'now', name);
    const sorted = [...labels].sort((a, b) => a.left - b.left);
    assert.deepEqual(sorted, labels, `${name}: in order`);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].left >= sorted[i - 1].right, `${name}: ${JSON.stringify(sorted)}`);
    assert.equal(count(row(html, 'c'), /<title>\d+\w pause<\/title>/g), 2, `${name}: both keep their tooltip`);
  }
  const css = file('board.css');
  assert.match(css, /\.lanebox\s*\{[^}]*container-type:\s*inline-size/);
  assert.match(css, /@container \(max-width: 179px\) \{\s*\.lane \.pause\s*\{\s*display:\s*none/);
});

test('ui review: a repaint skipped while a comment is typed is made up afterwards', async (t) => {
  let typing = false;
  const el = { innerHTML: '', scrollTop: 0, hidden: true, focus() {} };
  const dr = createDrawer({ apiBase: '/api', api: async () => '# Spec', el, hold: () => typing });
  dr.open('r1');
  dr.show(detail('r1', [], { artifacts: ['spec/SPEC.md'] }));
  dr.click({ tab: 'documents' });
  typing = true;
  await flush();
  await sleep(20);
  assert.ok(el.innerHTML.includes('Loading'), 'held');
  typing = false;
  dr.resume();
  assert.ok(!el.innerHTML.includes('Loading'), el.innerHTML);

  const gate = card({ id: 'g1', status: 'awaiting_human', state: 'waiting', needs: { kind: 'gate', gate: 'spec', artifact: 'spec/SPEC.md' } });
  let title = 'before';
  const p = await page(t, 'blur', (url) => {
    if (url === '/api/board') return json(board([{ ...gate, title }]));
    return json(detail('g1', [], { board: { card: { ...gate, title }, rounds: [], agents: [] } }));
  }, { hash: '#v=inbox' });
  p.doc.activeElement = { tagName: 'TEXTAREA', dataset: {} };
  title = 'after';
  await p.live();
  assert.ok(!p.panel().innerHTML.includes('after') && !p.els.needs.innerHTML.includes('after'));
  // A press that takes the focus must land before anything is redrawn.
  for (const fn of p.win.on.pointerdown) fn();
  p.doc.activeElement = null;
  for (const fn of p.panel().on.focusout) fn();
  await sleep(20);
  assert.ok(!p.panel().innerHTML.includes('after'), 'not while the pointer is down');
  for (const fn of p.win.on.pointerup) fn();
  await sleep(20);
  assert.ok(p.panel().innerHTML.includes('after') && p.els.needs.innerHTML.includes('after'));
});

test('ui review: pressing Inbox again keeps the picked run', async (t) => {
  const gate = (id) => card({ id, status: 'awaiting_human', state: 'waiting', needs: { kind: 'gate', gate: 'spec', artifact: 'spec/SPEC.md' } });
  const p = await page(t, 'inbox-again', (url) => (url === '/api/board' ? json(board([gate('g1'), gate('g2')])) : json(detail(url.split('/').at(-1)))), { hash: '#v=inbox' });
  await p.click(p.els.needs, '[data-need]', { need: 'g2' });
  let stayed = 0;
  await p.click(p.els.menu, 'a', { k: 'v-inbox' }, { preventDefault: () => stayed++ });
  assert.equal(stayed, 1, 'the link changes nothing');
  assert.equal(p.loc.hash, '#v=inbox&run=g2');
});
