import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHash, apiBaseFor, buildNav, renderNav, viewOf, loadProjects } from '../dashboard/nav.js';
import { loadBoards } from '../dashboard/projects.js';
import { createController, makeApi } from '../dashboard/board.js';

const DASH = fileURLToPath(new URL('../dashboard', import.meta.url));
const NOW = '2026-12-15T12:00:00.000Z';
const HOSTILE = '<img src=x onerror=alert(1)>';
const APP = 'app-one-1a2b3c';
const GONE = 'gone-aaaaaa';
const ODD = 'odd-abcdef';

const entry = (id, name, over = {}) => ({ id, name, available: true, running: 0, needs_you: 0, cost_today_usd: 0, unreadable: 0, error: null, ...over });
const central = () => ({
  mode: 'central', server_now: NOW,
  projects: [entry(APP, 'App One', { running: 2, needs_you: 1 }), entry(GONE, 'Gone', { available: false, cost_today_usd: null }), entry(ODD, HOSTILE)],
});
const single = () => ({ mode: 'single', projects: [entry('solo-123456', 'solo')] });

test('board B-48 hash, apiBase, nav model and select', () => {
  // The hash names the view; anything that is not a well-formed id is the All view, flagged.
  const ALL = { view: 'all' };
  const BAD = { view: 'all', invalid: true };
  for (const [hash, want] of [
    ['', ALL], ['#', ALL], ['#all', ALL], [undefined, ALL],
    [`#p=${APP}`, { view: 'project', id: APP }],
    [`#p=${APP}&x=1`, { view: 'project', id: APP }],
    ['#p=unknown-0a0b0c', { view: 'project', id: 'unknown-0a0b0c' }],
    ['#p=../x', BAD], ['#p=%2e%2e', BAD], ['#p=UPPER-123456', BAD], ['#p=%E0%A4%A', BAD], ['#p=', BAD],
    [`#p=${'a'.repeat(70)}-123456`, BAD],
  ]) assert.deepEqual(parseHash(hash), want, String(hash));

  assert.equal(apiBaseFor('central', APP), `/api/p/${APP}`);
  assert.equal(apiBaseFor('single'), '/api');
  assert.equal(apiBaseFor('central'), '/api', 'the All view reads the plain prefix');

  // No hash: All projects is active, even with one project registered.
  const none = buildNav(central(), parseHash(''));
  assert.deepEqual(none.items.map((i) => i.id), [APP, GONE, ODD], 'registry order');
  assert.equal(none.mode, 'central');
  assert.equal(none.allActive, true);
  assert.equal(none.activeId, null);
  assert.equal(none.notice, null);
  assert.deepEqual(none.items[0], { id: APP, name: 'App One', available: true, running: 2, needs_you: 1, active: false, unavailable: false });
  const one = { mode: 'central', projects: [entry(APP, 'App One')] };
  assert.equal(buildNav(one, parseHash('')).allActive, true, 'one registered project still opens on All projects');

  const picked = buildNav(central(), parseHash(`#p=${APP}`));
  assert.equal(picked.activeId, APP);
  assert.equal(picked.allActive, false);
  assert.deepEqual(picked.items.map((i) => i.active), [true, false, false]);
  assert.equal(picked.notice, null);

  const unknown = buildNav(central(), parseHash('#p=unknown-0a0b0c'));
  assert.deepEqual([unknown.activeId, unknown.allActive, unknown.notice], [null, true, 'Project not found']);
  for (const h of ['#p=../x', '#p=%2e%2e', '#p=UPPER-123456', '#p=%E0%A4%A']) {
    const n = buildNav(central(), parseHash(h));
    assert.deepEqual([n.activeId, n.allActive, n.notice], [null, true, 'Project not found'], h);
  }
  const gone = buildNav(central(), parseHash(`#p=${GONE}`));
  assert.deepEqual([gone.activeId, gone.allActive, gone.notice], [null, true, "This project's folder is not available"]);
  assert.equal(gone.items[1].unavailable, true);
  assert.equal(gone.items[1].active, false);

  const solo = buildNav(single(), parseHash(''));
  assert.deepEqual([solo.mode, solo.items.length, solo.allActive, solo.activeId, solo.notice], ['single', 1, false, 'solo-123456', null]);
  assert.equal(renderNav(solo), '', 'single-project mode has no switcher');

  // What the page does with the model: one view per hash.
  assert.deepEqual(viewOf(none), { key: 'all', apiBase: '/api', all: true });
  assert.deepEqual(viewOf(picked), { key: APP, apiBase: `/api/p/${APP}`, all: false });
  assert.deepEqual(viewOf(gone), { key: 'all', apiBase: '/api', all: true });
  assert.deepEqual(viewOf(solo), { key: 'single', apiBase: '/api', all: false });

  // The bar: a tab list and a select with the same entries, All projects first.
  const html = renderNav(picked);
  assert.match(html, /class="nav-tabs"/);
  assert.match(html, /<select class="nav-select"/);
  const tabs = html.slice(html.indexOf('class="nav-tabs"'), html.indexOf('</ul>'));
  const select = html.slice(html.indexOf('<select'), html.indexOf('</select>'));
  assert.ok(tabs.indexOf('All projects') < tabs.indexOf('App One'), 'All projects first in the tabs');
  assert.ok(select.indexOf('All projects') < select.indexOf('App One'), 'All projects first in the select');
  assert.match(tabs, new RegExp(`<a [^>]*href="#p=${APP}"[^>]*aria-current="page"`), 'the active tab is marked');
  assert.match(tabs, /href="#all"/);
  assert.match(select, new RegExp(`<option value="${APP}" selected`), 'the active option is selected');
  assert.match(select, new RegExp(`<option value="${GONE}" disabled[^>]*>[^<]*unavailable`), 'the unavailable option is disabled and labelled');
  assert.ok(!tabs.includes(`href="#p=${GONE}"`), 'the unavailable project is not a link');
  assert.match(tabs, /2 running/);
  assert.match(tabs, /1 needs you/);
  assert.match(select, /2 running/);
  assert.ok(!html.includes('<img') && html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'hostile names are escaped text');
  assert.match(renderNav(none), /<option value="all" selected/);
  assert.match(renderNav(none), /href="#all"[^>]*aria-current="page"/);
  assert.match(renderNav(unknown), /Project not found/);
  assert.match(renderNav(gone), /This project&#39;s folder is not available/);

  // A link or an option value only for an id that passes the syntax.
  const bad = renderNav({ mode: 'central', items: [{ id: '../x', name: 'evil', available: true, running: 0, needs_you: 0, active: false, unavailable: false }], allActive: true, activeId: null, notice: null });
  assert.ok(!bad.includes('href="#p=../x"') && !bad.includes('value="../x"'), bad);
  assert.match(bad, /evil/);

  // nav.js builds a path in two places only: `apiBaseFor` and the project-list fetch.
  const code = fs.readFileSync(path.join(DASH, 'nav.js'), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\/?\*)/.test(l));
  assert.deepEqual(code.filter((l) => /(["'`])\/?api\//.test(l)).map((l) => l.trim().split(' ')[2]), ['apiBaseFor', 'loadProjects']);

  // Narrow screens: the tabs give way to the select at 640 px.
  const css = fs.readFileSync(path.join(DASH, 'board.css'), 'utf8');
  const media = /@media \(max-width: 640px\) \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(media, 'a 640 px rule exists');
  assert.match(media[1], /\.nav-tabs\s*\{\s*display:\s*none/);
  assert.match(media[1], /\.nav-select\s*\{\s*display:\s*block/);
  assert.match(css.replace(media[0], ''), /\.nav-select\s*\{[^}]*display:\s*none/, 'the select is hidden on wide screens');
});

// A fake page: every request is recorded, event sources are inspectable.
function harness() {
  const log = { urls: [], sources: [], painted: [], errors: [] };
  const fetchFn = async (url, init = {}) => {
    log.urls.push(url);
    const body = url === '/api/projects' ? central()
      : url.endsWith('/board') ? { repo: 'x', error: null, server_now: NOW, columns: [], cards: [], unreadable: [], hidden_done: 0, review_queue_max: 3 }
        : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  class Source {
    constructor(url) { this.url = url; this.closed = false; this.listeners = {}; log.sources.push(this); }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    close() { this.closed = true; }
  }
  const view = { board: (b) => log.painted.push(b), error: (m) => log.errors.push(m), live() {}, closeDrawer() {} };
  return { log, fetchFn, Source, view };
}
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };

test('board B-48 a view switch stops the old controller and the stream URL follows the view', async () => {
  const h = harness();
  const timers = [];
  const common = { token: 'tok', fetchFn: h.fetchFn, EventSourceCtor: h.Source, view: h.view, drafts: {}, now: () => 0, setTimeout: (fn) => timers.push(fn) && timers.length, clearTimeout() {} };

  // The All view: `load` replaces the board fetch, the stream is `/api/events`.
  const api = makeApi('tok', h.fetchFn);
  const all = viewOf(buildNav(central(), parseHash('')));
  const ctlAll = createController({
    ...common, apiBase: all.apiBase,
    load: async (call) => {
      const payload = await loadProjects(call);
      return { payload, boards: await loadBoards(call, payload.projects, (id) => apiBaseFor('central', id)) };
    },
  });
  ctlAll.start();
  await flush();
  assert.equal(h.log.sources[0].url, '/api/events?t=tok');
  assert.ok(h.log.urls.includes('/api/projects'));
  assert.ok(h.log.urls.includes(`/api/p/${APP}/board`), 'one board per available project');
  assert.ok(!h.log.urls.some((u) => u.includes(GONE)), 'an unavailable project is not fetched');
  assert.equal(h.log.painted.length, 1);
  assert.deepEqual(Object.keys(h.log.painted[0].boards).sort(), [APP, ODD].sort());

  // Switch to a project: the old controller is stopped before the new one starts.
  ctlAll.stop();
  const before = h.log.urls.length;
  const picked = viewOf(buildNav(central(), parseHash(`#p=${APP}`)));
  const ctlOne = createController({ ...common, apiBase: picked.apiBase });
  ctlOne.start();
  await flush();
  assert.equal(h.log.sources[0].closed, true, 'the All stream is closed');
  assert.equal(h.log.sources[1].url, `/api/p/${APP}/events?t=tok`);
  h.log.sources[0].onmessage?.({ data: `changed:${APP}` });
  h.log.sources[0].listeners.cost?.({ data: '{}' });
  await flush();
  const painted = h.log.painted.length;
  for (const fn of timers.splice(0)) fn();
  await flush();
  assert.equal(h.log.painted.length, painted, 'a message and a timer of the old view paint nothing');
  assert.ok(h.log.urls.slice(before).every((u) => u.startsWith(`/api/p/${APP}/`)), `after the switch only the project is read: ${h.log.urls.slice(before)}`);
  assert.equal(await api('/api/projects').then((p) => p.mode), 'central');
  ctlOne.stop();
});
