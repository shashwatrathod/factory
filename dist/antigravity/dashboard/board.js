// The board page. Plain browser JavaScript, no dependencies.
// Every request goes through `apiBase` (the plain api prefix in single-project mode, the per-project one in
// central mode); nothing below hard-codes a project route. The `render*` functions return HTML strings and escape everything they insert.
// DOM wiring starts only when `document` exists, so node tests can import this file.

import { titleOf } from './board-model.js';
import { createDrawer } from './drawer.js';
import { createEconomics } from './economics.js';
import { apiBaseFor, buildNav, loadProjects, parseHash, renderNav, viewOf } from './nav.js';
import { buildOverview, loadBoards, renderOverview } from './projects.js';

const MIN_GAP_MS = 1000;
const CHIPS = ['gate', 'verifier', 'critic'];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);
const ms = (t) => Date.parse(t);

/** The project id in a central `apiBase`, else null. */
export const projectOf = (apiBase) => {
  const [, , p, id] = String(apiBase).split('/');
  return p === 'p' ? id || null : null;
};

/** Where a comment draft is kept: `run/gate`, or `project/run/gate` in central mode. */
export const draftKey = (apiBase, run, gate) => [projectOf(apiBase), run, gate].filter(Boolean).join('/');

/** 38m 12s, 1h 04m, 9s. */
export function duration(n) {
  const s = Math.max(0, Math.floor(n / 1000));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return m ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
}

// ---- rendering ---------------------------------------------------------------------------------

const chip = (text, cls = '') => `<span class="chip${cls ? ` ${cls}` : ''}">${esc(text)}</span>`;
/** The page's clock in ms: `ctx.now` (ms), else the server's own time. */
const nowOf = (board, ctx) => ctx?.now ?? (ms(board.server_now) || Date.now());
const heading = (c) => `${c.issue ? `#${esc(c.issue)} ` : ''}${esc(c.title)}`;

/** The cost as an estimate, with markers for partial coverage and a refresh that failed or timed out. */
function costHtml(cost, refresh) {
  if (!cost) return '';
  if (cost.error) return `<span class="mark bad">cost unavailable: ${esc(cost.error)}</span>`;
  // null means unknown (no transcripts, or only unpriced models); a real 0 is still $0.0000.
  const known = typeof cost.usd === 'number' && Number.isFinite(cost.usd);
  const out = [`<span class="cost">${known ? `$${cost.usd.toFixed(4)}` : 'cost unknown'} · estimate</span>`];
  if (cost.coverage !== 'full') out.push('<span class="mark">partial</span>');
  if (refresh && ['timeout', 'failed'].includes(refresh.state)) out.push(`<span class="mark stale" title="${esc(refresh.error)}">may be out of date</span>`);
  return out.join(' ');
}

function timeHtml(c, now) {
  const tip = 'time agents worked plus time waiting on you; pauses are not counted';
  if (typeof c.active_ms === 'number') {
    if (c.state === 'done') return `<span class="time" title="${tip}">${duration(c.active_ms)}</span>`;
    if (!c.started) return '';
    // Active and waiting tasks keep counting from the server's clock; the others hold still.
    if (['active', 'waiting'].includes(c.state)) return `<span class="time" data-base="${c.active_ms}" data-at="${now}" title="${tip}">${duration(c.active_ms)}</span>`;
    return `<span class="time" title="${tip}">${duration(c.active_ms)}</span>`;
  }
  if (c.state === 'done') return c.ended && c.started ? `<span class="time">${duration(ms(c.ended) - ms(c.started))}</span>` : '';
  if (!['active', 'waiting', 'pr'].includes(c.state) || !c.started) return '';
  return `<span class="time" data-since="${esc(c.started)}">${duration(now - ms(c.started))}</span>`;
}

/** One card. The chips are those of the card's current round (the last entry for its slice). */
export function renderCard(c, now) {
  const rounds = (c.chips || []).filter((x) => x.slice === c.slice);
  const current = rounds.at(-1) || (c.chips || []).at(-1);
  const results = current ? CHIPS.map((k) => {
    const r = current[k]?.result || 'pending';
    return chip(`${k} ${r}`, r === 'PASS' ? 'pass' : r === 'REJECT' ? 'rej' : 'pend');
  }).join('') : '';
  const marks = [
    c.stage ? chip(c.stage) : '',
    c.slices > 1 ? chip(`slice ${c.slice}/${c.slices}`) : '',
    c.round > 1 ? chip(`round ${c.round}`, 'rej') : '',
    c.revision ? chip(`revision ${c.revision}`) : '',
    c.state === 'waiting' || c.state === 'pr' ? chip('● needs you', 'amber') : '',
    c.state === 'blocked' || c.state === 'failed' ? chip(c.state, 'rej') : '',
  ].join('');
  const line = c.status_line?.text ? `<div class="status"><span class="from">${esc(c.status_line.from)}</span>: ${esc(c.status_line.text)}</div>` : '';
  return `<article class="card ${esc(c.state)}" data-run="${esc(c.id)}" tabindex="0">
<b class="title">${heading(c)}</b>
<div class="row">${marks}</div>
${c.live?.text ? `<div class="live">${esc(c.live.text)}</div>` : ''}
<div class="row">${results}</div>
<div class="row">${timeHtml(c, now)}${costHtml(c.cost, c.cost_refresh)}</div>
${line}</article>`;
}

/**
 * What stands below the Done cards: the hidden count with a Show button or, once `GET <apiBase>/runs` answered
 * (`older` is `{ state, runs?, error? }`), a row for every done run that has no card, newest first.
 */
function olderHtml(board, older) {
  if (!(board.hidden_done > 0)) return '';
  if (older?.state === 'loaded') {
    const shown = new Set((board.cards || []).map((c) => c.id));
    return older.runs
      .filter((r) => r.status === 'done' && !shown.has(r.id))
      .sort((a, b) => String(b.created).localeCompare(String(a.created)))
      .map((r) => `<article class="card older-run" data-run="${esc(r.id)}" tabindex="0"><b class="title">${heading({ issue: r.issue, title: titleOf(r.task) })}</b><div class="row">${costHtml(r.cost)}</div></article>`)
      .join('\n');
  }
  const count = `<p class="older">${board.hidden_done} older run${board.hidden_done === 1 ? '' : 's'} hidden`;
  const button = (label) => `<button type="button" data-older="1">${label}</button>`;
  if (older?.state === 'loading') return `${count} · Loading…</p>`;
  if (older?.state === 'error') return `${count}</p><p class="notice">Could not load older runs: ${esc(older.error)}</p>${button('Try again')}`;
  return `${count} ${button('Show')}</p>`;
}

/** The columns with their cards. */
export function renderColumns(board, ctx = {}) {
  const now = nowOf(board, ctx);
  const cards = board.cards || [];
  const older = olderHtml(board, ctx.older);
  const cols = (board.columns || []).map((col) => `<section class="col${col.dimmed ? ' dimmed' : ''}" data-col="${esc(col.id)}">
<h3>${esc(col.label)} <span class="count">${esc(col.count)}</span>${col.role ? `<small>${esc(col.role)} · ${esc(col.model ?? '—')}</small>` : ''}</h3>
${cards.filter((c) => c.column === col.id).map((c) => renderCard(c, now)).join('\n')}${col.kind === 'done' ? older : ''}</section>`);
  const empty = !cards.length && !board.hidden_done ? '<p class="empty">No runs yet. Start one with /factory:run.</p>' : '';
  return empty + cols.join('\n');
}

function needHtml(c, ctx) {
  const n = c.needs;
  const lead = `<b>${heading(c)}</b>`;
  let body = '';
  if (n.kind === 'gate') {
    const key = draftKey(ctx.apiBase, c.id, n.gate);
    const at = `data-run="${esc(c.id)}" data-gate="${esc(n.gate)}"`;
    body = `<span class="what">approve ${esc(n.gate)}</span>${n.artifact ? ` <span class="from">${esc(n.artifact)}</span>` : ''}
<textarea rows="2" data-key="${esc(key)}" aria-label="Comment" placeholder="Comment (required to request changes)">${esc((ctx.drafts || {})[key] || '')}</textarea>
<div class="row"><button class="pri" data-act="approve" ${at}>Approve</button><button data-act="reject" ${at}>Request changes</button></div>`;
  } else if (n.kind === 'pr') {
    const link = https(n.url);
    const text = [link ? null : n.url, n.command].filter(Boolean).map((t) => `<code>${esc(t)}</code>`).join(' ');
    body = `<span class="what">review PR</span> ${link ? `<a href="${esc(link)}" target="_blank" rel="noreferrer">Open on GitHub</a>` : ''}${text}`;
  } else {
    body = `<span class="what bad">${esc(c.state)}</span> ${esc(n.reason || '')}`;
  }
  return `<div class="need" data-need="${esc(c.id)}">${lead} ${body}</div>`;
}

/** The Needs-you strip: every card that has a `needs`. Empty string when nothing needs the operator. */
export function renderNeeds(board, ctx = {}) {
  const list = (board.cards || []).filter((c) => c.needs);
  return list.length ? `<b class="amber">Needs you (${list.length})</b>\n${list.map((c) => needHtml(c, ctx)).join('\n')}` : '';
}

/** Repo and review queue. */
export function renderHead(board) {
  const queue = (board.cards || []).filter((c) => c.status === 'pr_open').length;
  return `<h1>Factory <span>${esc(board.repo)}</span></h1>
${board.review_queue_max === null || board.review_queue_max === undefined ? '' : chip(`review queue ${queue}/${board.review_queue_max}`)}`;
}

export function renderBanner(board) {
  const lines = [board.error, ...(board.unreadable || []).map((u) => `Could not read run ${u.id}: ${u.error}`)].filter(Boolean);
  return lines.map((l) => `<p class="banner" role="alert">${esc(l)}</p>`).join('\n');
}

export const renderBoard = (board, ctx = {}) =>
  `<header>${renderHead(board)}</header>\n${renderBanner(board)}\n<div class="needs">${renderNeeds(board, ctx)}</div>\n<main class="board">${renderColumns(board, ctx)}</main>`;

/** A re-render would take the focus from a comment being typed, so the Needs-you strip waits. */
export const shouldHoldRender = (tag) => String(tag || '').toUpperCase() === 'TEXTAREA';

/** Draws a board into `regions` ({head, banner, needs, cols}); `activeTag` is the focused element's tag name. */
export function paint(board, ctx, regions, activeTag) {
  regions.head.innerHTML = renderHead(board);
  regions.banner.innerHTML = renderBanner(board);
  if (!shouldHoldRender(activeTag)) regions.needs.innerHTML = renderNeeds(board, ctx);
  regions.cols.innerHTML = renderColumns(board, ctx);
}

// ---- requests and decisions -----------------------------------------------------------------------

/** `api(path, options)` over `fetchFn`: sends the token, returns parsed JSON or text, throws the server's error message. */
export function makeApi(token, fetchFn) {
  return async (path, options = {}) => {
    const res = await fetchFn(path, { ...options, headers: { 'x-factory-token': token, ...options.headers } });
    const body = (res.headers.get('content-type') || '').includes('json') ? await res.json() : await res.text();
    if (!res.ok) throw new Error(body.error || res.statusText);
    return body;
  };
}

/**
 * Approve or Request changes. Request changes needs a comment, here and on the server. A failure goes to the
 * banner and keeps the draft; success clears the draft and asks for a refetch. True when the decision was sent.
 * `stopped()` is checked again once the request returns: a stopped page's late answer touches nothing.
 */
export async function decide({ apiBase, run, gate, decision, drafts, api, banner, refetch, stopped = () => false }) {
  const key = draftKey(apiBase, run, gate);
  const comment = drafts[key] || '';
  if (decision === 'reject' && !comment.trim()) {
    banner('Write a comment saying what to change, then press Request changes.');
    return false;
  }
  try {
    await api(`${apiBase}/gates/${encodeURIComponent(run)}/${encodeURIComponent(gate)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision, comment }),
    });
  } catch (e) {
    if (!stopped()) banner(e.message);
    return false;
  }
  if (stopped()) return false;
  delete drafts[key];
  banner('');
  refetch();
  return true;
}

/**
 * Turns stream messages into fetches, never closer than 1000 ms: a message after a quiet second fetches at once,
 * one inside the window gives a single trailing fetch at last + 1000. Fetches the watched run's detail too.
 * A project page ignores messages that name another project.
 */
export function createRefetcher({ apiBase, fetchBoard, fetchRun, onError = () => {}, now = Date.now, setTimeout: later = setTimeout, clearTimeout: cancel = clearTimeout }) {
  const mine = projectOf(apiBase);
  let [last, timer, run, busy, again, stopped] = [-Infinity, null, null, false, false, false];
  async function go() {
    timer = null;
    if (stopped) return;
    busy = true;
    last = now();
    try {
      await fetchBoard();
      if (run && !stopped) await fetchRun(run);
    } catch (e) {
      if (!stopped) onError(e);
    }
    busy = false;
    if (again && !stopped) { again = false; poke(); }
  }
  function poke() {
    if (stopped || timer !== null) return;
    if (busy) { again = true; return; }
    const wait = last + MIN_GAP_MS - now();
    if (wait <= 0) go();
    else timer = later(go, wait);
  }
  const named = (id) => !(mine && id && id !== mine);
  return {
    poke,
    watch: (id) => { run = id; },
    changed: (data) => { if (named(/^changed:(.+)$/.exec(String(data))?.[1])) poke(); },
    cost: (data) => {
      let project;
      try { project = JSON.parse(data)?.project; } catch { /* a bad payload still means "something moved" */ }
      if (named(project)) poke();
    },
    stop: () => { stopped = true; cancel(timer); timer = null; },
  };
}

/**
 * One board page on one `apiBase`: fetches the board, listens to `<apiBase>/events`, posts decisions.
 * `view` is `{board(b), run(detail), older(state), error(msg), live(text), closeDrawer()}` (`run` and `older` are optional). After `stop()` it makes no request and draws nothing.
 * `load(api)` replaces the board fetch (the All-projects view loads the project list and every board).
 */
export function createController({ apiBase, token = '', fetchFn, EventSourceCtor, view, drafts, now, setTimeout: later, clearTimeout: cancel, load }) {
  const api = makeApi(token, fetchFn);
  let [stopped, source, askingOlder] = [false, null, false];
  const refetch = createRefetcher({
    apiBase, now, setTimeout: later, clearTimeout: cancel,
    fetchBoard: async () => {
      const board = await (load ? load(api) : api(`${apiBase}/board`));
      if (stopped) return;
      view.board(board);
      view.error('');
    },
    fetchRun: async (id) => {
      const detail = await api(`${apiBase}/runs/${encodeURIComponent(id)}`);
      if (!stopped) view.run?.(detail);
    },
    onError: (e) => view.error(e.message),
  });
  return {
    start() {
      refetch.poke();
      source = new EventSourceCtor(`${apiBase}/events?t=${encodeURIComponent(token)}`);
      source.onopen = () => { if (!stopped) { view.live('live'); refetch.poke(); } };
      source.onmessage = (e) => { if (!stopped) refetch.changed(e.data); };
      source.addEventListener('cost', (e) => { if (!stopped) refetch.cost(e.data); });
      source.onerror = () => { if (!stopped) view.live('disconnected'); };
    },
    decide: async (run, gate, decision) => !stopped && decide({ apiBase, run, gate, decision, drafts, api, banner: (m) => view.error(m), refetch: refetch.poke, stopped: () => stopped }),
    /** Every run, however old: asked only when the operator presses Show or Try again. */
    async showOlder() {
      if (stopped || askingOlder) return;
      askingOlder = true;
      view.older?.({ state: 'loading' });
      let out;
      try { out = { state: 'loaded', runs: (await api(`${apiBase}/runs`)).runs || [] }; } catch (e) { out = { state: 'error', error: e.message }; }
      askingOlder = false;
      if (!stopped) view.older?.(out);
    },
    openRun(id) { refetch.watch(id); refetch.poke(); },
    closeRun() { refetch.watch(null); },
    stop() {
      stopped = true;
      refetch.stop();
      source?.close();
      view.closeDrawer?.();
    },
  };
}

// ---- the page --------------------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const tokenOf = () => new URLSearchParams(location.search).get('t') || '';

/** Empties the page regions a view drew into, so the next view starts clean. */
function clearPage() {
  for (const id of ['head', 'banner', 'needs', 'cols']) $(id).innerHTML = '';
  $('error').hidden = true;
}

/**
 * The Economics panel (`#economics`) and its header button (`#econ-open`). `all` is the All-projects view, which loads the
 * ledger of every project. Returns the controller; `stop()` removes the listeners and the panel's contents.
 */
function mountEconomics({ apiBase, api, all = false }) {
  const el = $('economics');
  const btn = $('econ-open');
  btn.hidden = false;
  const econ = createEconomics({ apiBase, api, el, all, baseOf: (id) => apiBaseFor('central', id) });
  const open = () => (econ.isOpen() ? econ.close() : econ.open());
  const click = (e) => {
    const b = e.target.closest?.('[data-econ-close],tr[data-run]');
    if (b) econ.click(b.dataset);
  };
  const keys = (e) => { if (e.key === 'Enter' && e.target.matches?.('tr[data-run]')) econ.click(e.target.dataset); };
  btn.addEventListener('click', open);
  el.addEventListener('click', click);
  el.addEventListener('keydown', keys);
  return {
    refresh: econ.refresh,
    stop() { btn.removeEventListener('click', open); el.removeEventListener('click', click); el.removeEventListener('keydown', keys); econ.stop(); btn.hidden = true; },
  };
}

/** Wires the DOM for one project's `apiBase`; returns a function that stops it and clears what it drew. */
function mountProject(apiBase) {
  const token = tokenOf();
  const drafts = (window.factoryDrafts ||= {});
  const regions = { head: $('head'), banner: $('banner'), needs: $('needs'), cols: $('cols') };
  regions.cols.className = 'board';
  let [offset, ctl, last, older] = [0, null, null, undefined];
  const el = Object.assign(document.createElement('aside'), { id: 'drawer', className: 'drawer', hidden: true, tabIndex: -1 });
  el.setAttribute('aria-label', 'Run details');
  document.body.append(el);
  const econ = mountEconomics({ apiBase, api: makeApi(token, (url, init) => fetch(url, init)) });
  const drawer = createDrawer({
    apiBase, el, drafts, now: () => Date.now() + offset, onClose: () => ctl.closeRun(),
    api: makeApi(token, (url, init) => fetch(url, init)), keyOf: (run, gate) => draftKey(apiBase, run, gate),
    hold: () => shouldHoldRender(document.activeElement?.tagName),
  });
  const view = {
    board(board) {
      offset = ms(board.server_now) - Date.now();
      drawer.setColumns(board.columns);
      econ.refresh();
      last = board;
      paint(board, { apiBase, token, drafts, older, now: ms(board.server_now) }, regions, document.activeElement?.tagName);
    },
    older(state) {
      older = state;
      if (last) regions.cols.innerHTML = renderColumns(last, { older, now: Date.now() + offset });
    },
    run: (detail) => drawer.show(detail),
    error(message) { $('error').textContent = message; $('error').hidden = !message; drawer.note(message); },
    live(text) { $('live').textContent = text; },
    closeDrawer: () => { drawer.stop(); econ.stop(); },
  };
  ctl = createController({ apiBase, token, fetchFn: (url, init) => fetch(url, init), EventSourceCtor: EventSource, view, drafts, now: Date.now, setTimeout: (f, n) => setTimeout(f, n), clearTimeout: (t) => clearTimeout(t) });
  const click = (e) => {
    const b = e.target.closest?.('button[data-act]');
    if (b) ctl.decide(b.dataset.run, b.dataset.gate, b.dataset.act);
  };
  const type = (e) => { if (e.target.dataset?.key) drafts[e.target.dataset.key] = e.target.value; };
  const openCard = (e) => {
    if (e.target.closest?.('[data-older]')) { ctl.showOlder(); return; }
    const card = e.target.closest?.('article.card[data-run]');
    if (!card) return;
    drawer.open(card.dataset.run);
    ctl.openRun(card.dataset.run);
  };
  const keys = (e) => { if (e.key === 'Enter' && e.target.matches?.('article.card')) openCard(e); };
  const tabs = (e) => {
    const b = e.target.closest?.('[data-tab],[data-files],[data-log],[data-close],[data-agent],[data-back],[data-task],[data-containers],[data-refresh]');
    if (b) drawer.click(b.dataset);
  };
  const onEscape = (e) => {
    if (e.key === 'Escape') drawer.close();
    else if (e.key === 'Enter' && e.target.matches?.('tr[data-agent]')) drawer.click(e.target.dataset);
  };
  regions.needs.addEventListener('click', click);
  regions.needs.addEventListener('input', type);
  regions.cols.addEventListener('click', openCard);
  regions.cols.addEventListener('keydown', keys);
  for (const [name, fn] of [['click', click], ['click', tabs], ['input', type], ['keydown', onEscape]]) el.addEventListener(name, fn);
  // Timers tick locally from the server's clock; only the data moves on a refetch.
  const tick = setInterval(() => {
    for (const el of document.querySelectorAll('[data-since]')) el.textContent = duration(Date.now() + offset - ms(el.dataset.since));
    for (const el of document.querySelectorAll('[data-base]')) el.textContent = duration(Number(el.dataset.base) + Date.now() + offset - Number(el.dataset.at));
  }, 1000);
  ctl.start();
  return () => {
    clearInterval(tick);
    regions.needs.removeEventListener('click', click);
    regions.needs.removeEventListener('input', type);
    regions.cols.removeEventListener('click', openCard);
    regions.cols.removeEventListener('keydown', keys);
    ctl.stop();
    el.remove();
    clearPage();
  };
}

/** The All projects view: the project list and every project's board, redrawn on any project's change. */
function mountAll(onPayload) {
  const token = tokenOf();
  const main = $('cols');
  main.className = 'all';
  $('head').innerHTML = '<h1>Factory <span>All projects</span></h1>';
  const econ = mountEconomics({ apiBase: apiBaseFor('central'), api: makeApi(token, (url, init) => fetch(url, init)), all: true });
  const view = {
    board({ payload, boards }) {
      econ.refresh();
      // Draw first: onPayload may switch to a project, which stops this view and clears the page; the overview must never land in the project's area.
      main.innerHTML = renderOverview(buildOverview(payload.projects, boards, ms(payload.server_now) || Date.now()));
      onPayload(payload);
    },
    error(message) { $('error').textContent = message; $('error').hidden = !message; },
    live(text) { $('live').textContent = text; },
  };
  const ctl = createController({
    apiBase: apiBaseFor('central'), token, fetchFn: (url, init) => fetch(url, init), EventSourceCtor: EventSource, view, drafts: {}, now: Date.now,
    setTimeout: (f, n) => setTimeout(f, n), clearTimeout: (t) => clearTimeout(t),
    load: async (api) => {
      const payload = await loadProjects(api);
      return { payload, boards: await loadBoards(api, payload.projects, (id) => apiBaseFor('central', id)) };
    },
  });
  ctl.start();
  return () => { ctl.stop(); econ.stop(); clearPage(); };
}

/** The page: draws the nav bar from the project list and keeps exactly one view mounted for the hash. */
async function boot() {
  const api = makeApi(tokenOf(), (url, init) => fetch(url, init));
  let [payload, key, stop, drawn] = [null, null, null, ''];
  const route = () => {
    const model = buildNav(payload, parseHash(location.hash));
    const html = renderNav(model);
    if (html !== drawn) { $('nav').innerHTML = drawn = html; $('nav').hidden = !html; }
    const next = viewOf(model);
    if (next.key === key) return;
    // A switch stops the old view first: its stream, timers, drawer and banner are gone before the new one starts.
    stop?.();
    [key, stop] = [next.key, next.all ? mountAll(setPayload) : mountProject(next.apiBase)];
  };
  const setPayload = (p) => { payload = p; route(); };
  // If the list cannot be loaded the All view shows the error (single-project servers always answer).
  try { payload = await loadProjects(api); } catch { payload = { mode: 'central', projects: [] }; }
  route();
  window.addEventListener('hashchange', route);
  $('nav').addEventListener('change', (e) => {
    if (e.target.matches?.('select.nav-select')) location.hash = e.target.value === 'all' ? '#all' : `#p=${e.target.value}`;
  });
  if (payload.mode !== 'single') setInterval(() => loadProjects(api).then(setPayload, () => {}), 15000);
}

if (typeof document !== 'undefined') boot();
