import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawer } from '../dashboard/drawer.js';

const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const MD = 'arch/ARCHITECTURE.md';
const HTML = 'arch/ARCHITECTURE.html';
const url = (v) => `/page/p/r1/key/.factory/runs/r1/${HTML}?v=${v}`;
const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const card = (gated) => ({
  id: 'r1', title: 'Fix it', column: 'architect', stage: 'architect', slice: 1, slices: 1, round: 1, chips: [], live: { running: 0, total: 0, stale: 0 },
  status: gated ? 'awaiting_human' : 'running', state: gated ? 'waiting' : 'active', needs: gated ? { kind: 'gate', gate: 'architect', artifact: MD } : null,
});
/** Run detail before (`gated` false) or after the gate is requested. */
const detail = (gated, { pages = {}, version = 'v1' } = {}) => ({
  id: 'r1', task: 'Fix it', status: card(gated).status, stages: [], verdicts: [], history: [], events: [], cost: null, artifacts: [MD], pages,
  gates: gated ? [{ name: 'architect', status: 'pending', artifact: MD, requested: 't1' }] : [],
  versions: gated ? { architect: version } : {},
  board: { card: card(gated), rounds: [], agents: [], economics: {} },
});

/** A drawer whose Markdown requests answer at once, or wait for `release` while `slow` is set. */
function mounted() {
  const state = { slow: false, held: false, waiting: [] };
  const el = { innerHTML: '', className: '', scrollTop: 0, hidden: true, focus() {} };
  const drawer = createDrawer({
    apiBase: '/api', el, hold: () => state.held, loadMarkdown: async () => (t) => t,
    api: async () => (state.slow ? new Promise((r) => state.waiting.push(r)) : '# text'),
  });
  drawer.open('r1', { tab: 'documents' });
  const show = async (d) => { drawer.show(d); await flush(); };
  const release = async () => { state.slow = false; for (const r of state.waiting.splice(0)) r('# new text'); await flush(); };
  const unread = () => drawer.unread('r1', 'architect');
  return { drawer, state, show, release, unread, el };
}

test('B-28 a document opened before its gate is not approved unread', async () => {
  // Markdown: the gate arrives while the fetch for the current text is in flight.
  const md = mounted();
  await md.show(detail(false));
  md.state.slow = true;
  await md.show(detail(true));
  assert.equal(md.drawer.version('r1', 'architect'), undefined);
  assert.equal(md.unread(), true, 'old text on screen');
  md.drawer.click({ tab: 'gates' });
  assert.equal(md.unread(), true, 'still unread from another tab');
  md.drawer.click({ tab: 'documents' });
  await md.release();
  assert.equal(md.unread(), false);
  assert.equal(md.drawer.version('r1', 'architect'), 'v1');

  // The first fetch is still in flight.
  const first = mounted();
  first.state.slow = true;
  await first.show(detail(true));
  assert.equal(first.unread(), true);
  await first.release();
  assert.equal(first.unread(), false);

  // The repaint is held back: what is on screen predates the gate.
  const held = mounted();
  await held.show(detail(false));
  held.state.held = true;
  await held.show(detail(true));
  assert.equal(held.unread(), true);
  held.state.held = false;
  held.drawer.resume();
  await flush();
  assert.equal(held.unread(), false);

  // The page changed between being opened and the gate: unread until Reload.
  const frame = mounted();
  await frame.show(detail(false, { pages: { [HTML]: url(1) } }));
  await frame.show(detail(true, { pages: { [HTML]: url(2) } }));
  assert.equal(frame.unread(), true);
  assert.ok(frame.el.innerHTML.includes('This file changed.'));
  frame.drawer.click({ reload: '1' });
  assert.equal(frame.unread(), false);
  assert.equal(frame.drawer.version('r1', 'architect'), 'v1');

  // A page that did not change is current.
  const same = mounted();
  await same.show(detail(false, { pages: { [HTML]: url(1) } }));
  await same.show(detail(true, { pages: { [HTML]: url(1) } }));
  assert.equal(same.unread(), false);

  // Never shown: nothing to refuse, and no version.
  const hidden = mounted();
  hidden.drawer.click({ tab: 'gates' });
  await hidden.show(detail(true));
  assert.equal(hidden.unread(), false);
});

test('B-28 the Inbox refuses a decision on a document that is still loading', async (t) => {
  const els = {};
  const made = [];
  const posts = [];
  let release;
  const text = new Promise((r) => { release = r; });
  const make = () => {
    const on = {};
    return { on, innerHTML: '', textContent: '', hidden: false, className: '', dataset: {}, value: '', scrollTop: 0, addEventListener: (n, f) => { (on[n] ||= []).push(f); }, removeEventListener() {}, setAttribute() {}, remove() {}, focus() {}, append() {} };
  };
  const media = { matches: false, addEventListener() {} };
  const saved = {};
  const put = (name, value) => { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  put('document', { title: '', getElementById: (id) => (els[id] ??= make()), createElement: () => { made.push(make()); return made.at(-1); }, body: make(), querySelectorAll: () => [], activeElement: null });
  put('location', { search: '?t=tok', hash: '#v=inbox' });
  put('window', { addEventListener() {}, matchMedia: () => media });
  put('EventSource', class { addEventListener() {} close() {} });
  put('setInterval', () => 0);
  put('clearInterval', () => {});
  put('fetch', async (path, init = {}) => {
    if (path === '/api/projects') return json({ mode: 'single', projects: [] });
    if (init.method === 'POST') { posts.push(JSON.parse(init.body)); return json({ gate: {}, resumed: false }); }
    if (path === '/api/board') return json({ repo: 'demo', server_now: '2026-12-15T12:00:00.000Z', columns: [], cards: [card(true)], unreadable: [], hidden_done: 0 });
    if (path === '/api/runs/r1') return json(detail(true));
    return new Response(await text, { headers: { 'content-type': 'text/plain' } });
  });
  t.after(() => { for (const [name, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, name, d); else delete globalThis[name]; } });
  await import('../dashboard/board.js?decide');
  await flush();
  const panel = made.at(-1);
  const approve = async () => {
    const node = { dataset: { act: 'approve', run: 'r1', gate: 'architect' } };
    for (const fn of panel.on.click) fn({ target: { dataset: {}, matches: () => false, closest: (s) => (s === 'button[data-act]' ? node : null) } });
    await flush();
  };
  assert.ok(panel.innerHTML.includes('Loading…'), panel.innerHTML);
  await approve();
  assert.deepEqual(posts, []);
  assert.match(panel.innerHTML, /class="err" role="alert">[^<]*not loaded/);
  release('# text');
  await new Promise((r) => setTimeout(r, 1100)); // the refetch the refusal asked for
  await flush();
  await approve();
  assert.deepEqual(posts, [{ decision: 'approve', comment: '', version: 'v1' }]);
  await new Promise((r) => setTimeout(r, 1100)); // the decision's own refetch, before the fake page is taken away
  await flush();
});
