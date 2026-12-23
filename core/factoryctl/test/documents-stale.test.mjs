// B-24 with B-28: a version is sent only for text that is on screen, or with an out-of-date warning beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawer } from '../dashboard/drawer.js';

const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const MD = 'arch/ARCHITECTURE.md';
const HTML = 'arch/ARCHITECTURE.html';
const url = (v) => `/page/p/r1/key/a.html?v=${v}`;
const WARNING = 'The HTML version is older than the Markdown.';

/** The gate is requested at `gate` (null: no gate yet); `old` says the Markdown is newer than the page. */
const detail = ({ gate = 't1', version = 'v1', page = 1, old = false, artifact = MD } = {}) => ({
  id: 'r1', task: 'x', status: gate ? 'awaiting_human' : 'running', stages: [], verdicts: [], history: [], events: [], cost: null,
  artifacts: [MD], pages: { [HTML]: url(page) }, outdated: old ? [MD] : [], documents: { format: 'markdown+html' },
  gates: gate ? [{ name: 'architect', status: 'pending', artifact, requested: gate }] : [], versions: gate ? { architect: version } : {},
  board: { card: { id: 'r1', title: 'x', state: 'waiting', needs: gate ? { kind: 'gate', gate: 'architect' } : null }, rounds: [], agents: [], economics: {} },
});

function mounted() {
  const el = { innerHTML: '', className: '', scrollTop: 0, hidden: true, focus() {} };
  const state = { text: 'first text', stuck: false };
  const drawer = createDrawer({ apiBase: '/api', el, loadMarkdown: async () => (t) => t, api: async () => (state.stuck ? new Promise(() => {}) : state.text) });
  drawer.open('r1', { tab: 'documents' });
  const act = async (f) => { f(); await flush(); };
  return {
    state,
    show: (d) => act(() => drawer.show(d)),
    click: (data) => act(() => drawer.click(data)),
    async leaveAndReturn() { await this.click({ tab: 'gates' }); await this.click({ tab: 'documents' }); },
    framed: () => el.innerHTML.includes('<iframe'),
    warned: () => el.innerHTML.includes(WARNING),
    html: () => el.innerHTML,
    version: () => drawer.version('r1', 'architect'),
    unread: () => drawer.unread('r1', 'architect'),
  };
}
const revised = { version: 'v2', old: true };

test('B-24 a revised Markdown: the kept page warns, and Reload, tab return and a new gate show the Markdown', async () => {
  for (const [name, again] of [
    ['reload', (m) => m.click({ reload: '1' })],
    ['tab return', (m) => m.leaveAndReturn()],
    ['new gate', (m) => m.show(detail({ ...revised, gate: 't2' }))],
  ]) {
    const m = mounted();
    await m.show(detail());
    assert.equal(m.version(), 'v1');
    m.state.text = 'revised text';
    await m.show(detail(revised));
    assert.ok(m.framed() && m.warned(), `${name}: the frame stays, with the warning`);
    assert.equal(m.version(), 'v1', `${name}: the new version is not taken from the old page`);
    await again(m);
    assert.ok(!m.framed() && m.html().includes('revised text') && m.html().includes('showing the Markdown'), `${name}: ${m.html()}`);
    assert.equal(m.version(), 'v2', name);
  }
});

test('B-24 an explicit HTML choice is kept, and the old page counts only while its warning shows', async () => {
  const m = mounted();
  await m.show(detail());
  await m.click({ view: 'md' });
  await m.click({ view: 'html' });
  await m.show(detail(revised));
  for (const again of [() => m.click({ reload: '1' }), () => m.leaveAndReturn(), () => m.show(detail({ ...revised, gate: 't2' }))]) {
    await again();
    assert.ok(m.framed() && m.warned());
    assert.equal(m.version(), 'v2', 'sent with the warning beside it');
  }
  await m.click({ tab: 'gates' });
  assert.equal(m.version(), 'v1', 'elsewhere only the version that was read, which the server refuses');

  // Never read as current: nothing to send from another tab, so the decision is refused.
  const first = mounted();
  first.state.stuck = true;
  await first.show(detail(revised));
  await first.click({ view: 'html' });
  assert.ok(first.framed() && first.warned());
  assert.equal(first.version(), 'v2');
  await first.click({ tab: 'gates' });
  assert.equal(first.version(), undefined);
  assert.equal(first.unread(), true);
  await first.click({ agent: 'a1' });
  assert.equal(first.unread(), true);
});

test('B-24 the Inbox sends the new version only beside the warning', async (t) => {
  const els = {};
  const made = [];
  const posts = [];
  const make = (tag = 'div') => {
    const on = {};
    const el = { tag, on, children: [], attrs: {}, innerHTML: '', textContent: '', hidden: false, className: '', dataset: {}, value: '', scrollTop: 0, addEventListener: (n, f) => { (on[n] ||= []).push(f); }, removeEventListener() {}, setAttribute(k, v) { el.attrs[k] = v; }, remove() {}, focus() {}, append(...n) { el.children.push(...n); }, replaceChildren(...n) { el.children = n; } };
    return el;
  };
  const media = { matches: false, addEventListener() {} };
  const saved = {};
  const swap = (name, value) => { saved[name] = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  swap('document', { title: '', getElementById: (id) => (els[id] ??= make()), createElement: (tag) => { made.push(make(tag)); return made.at(-1); }, body: make(), querySelectorAll: () => [], activeElement: null });
  swap('location', { search: '?t=tok', hash: '#v=inbox' });
  swap('window', { addEventListener() {}, matchMedia: () => media });
  swap('EventSource', class { addEventListener() {} close() {} });
  swap('setInterval', () => 0);
  swap('clearInterval', () => {});
  const d = detail(revised);
  const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  swap('fetch', async (path, init = {}) => {
    if (path === '/api/projects') return json({ mode: 'single', projects: [] });
    if (init.method === 'POST') { posts.push(JSON.parse(init.body)); return json({ gate: {}, resumed: false }); }
    const card = { ...d.board.card, column: 'architect', stage: 'architect', slice: 1, slices: 1, round: 1, chips: [], live: { running: 0, total: 0, stale: 0 }, status: d.status };
    if (path === '/api/board') return json({ repo: 'demo', server_now: '2026-12-22T12:00:00.000Z', columns: [], cards: [card], unreadable: [], hidden_done: 0 });
    if (path === '/api/runs/r1') return json(d);
    return new Promise(() => {}); // the Markdown never arrives
  });
  t.after(() => { for (const [name, was] of Object.entries(saved)) { if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; } });
  await import('../dashboard/board.js?stale');
  await flush();
  const panel = made.find((e) => e.on.click);
  const press = async (selector, dataset) => {
    const node = { dataset };
    for (const fn of panel.on.click) fn({ target: { dataset: {}, matches: () => false, closest: (s) => (s.includes(selector) ? node : null) } });
    await flush();
  };
  const approve = () => press('button[data-act]', { act: 'approve', run: 'r1', gate: 'architect' });

  await press('[data-view]', { view: 'html' });
  await press('[data-tab]', { tab: 'gates' });
  await approve();
  assert.deepEqual(posts, [], 'no warning on screen: refused');
  await new Promise((r) => setTimeout(r, 1100)); // the refetch the refusal asked for
  await press('[data-tab]', { tab: 'documents' });
  await approve();
  assert.deepEqual(posts, [{ decision: 'approve', comment: '', version: 'v2' }]);
  await new Promise((r) => setTimeout(r, 1100));
  await flush();
});

test('B-17 the first HTML appearing does not replace the Markdown being read', async () => {
  const without = { ...detail(), pages: {} };
  const m = mounted();
  await m.show(without);
  await m.show(detail({ version: 'v2' }));
  assert.ok(!m.framed() && m.html().includes('first text'), m.html());
  await m.leaveAndReturn();
  assert.ok(m.framed(), 'coming back decides again');
});

test('B-24 the HTML becomes current later', async () => {
  const current = { version: 'v3', page: 2 };
  for (const [name, again] of [['tab return', (m) => m.leaveAndReturn()], ['new gate', (m) => m.show(detail({ ...current, gate: 't2' }))]]) {
    const m = mounted();
    await m.show(detail(revised));
    assert.ok(!m.framed());
    await m.show(detail(current));
    assert.ok(!m.framed() && !m.html().includes('showing the Markdown'), 'a live update does not swap the view');
    await again(m);
    assert.ok(m.framed() && !m.warned(), name);
    assert.equal(m.version(), 'v3', name);
  }

  // The old page stays framed: it keeps its warning and never stands for the version it was behind.
  const kept = mounted();
  kept.state.stuck = true;
  await kept.show(detail(revised));
  await kept.click({ view: 'html' });
  await kept.show(detail(current));
  assert.ok(kept.framed() && kept.warned() && kept.html().includes('This file changed.'));
  assert.equal(kept.version(), 'v2');
  await kept.click({ tab: 'gates' });
  assert.equal(kept.unread(), true);
  await kept.click({ tab: 'documents' });
  assert.ok(kept.framed() && !kept.warned());
  assert.equal(kept.version(), 'v3');
});

test('B-24 a page loaded before the gate and behind by then is warned about', async () => {
  const m = mounted();
  await m.show(detail({ gate: null }));
  await m.click({ view: 'md' });
  await m.click({ view: 'html' });
  await m.show(detail(revised));
  assert.ok(m.framed() && m.warned());
  await m.click({ tab: 'gates' });
  assert.equal(m.unread(), true);

  // An HTML gate document is what is approved, so a left-over newer Markdown does not hold it back.
  const html = mounted();
  await html.show(detail({ artifact: HTML, old: true }));
  await html.click({ view: 'html' });
  await html.click({ tab: 'gates' });
  assert.equal(html.version(), 'v1');
});
