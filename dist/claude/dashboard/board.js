// The board page. Plain browser JavaScript, no dependencies.
// Every request goes through `apiBase` (the plain api prefix in single-project mode, the per-project one in
// central mode); nothing below hard-codes a project route. The `render*` functions return HTML strings and escape everything they insert.
// DOM wiring starts only when `document` exists, so node tests can import this file.

import { titleOf } from './board-model.js';
import { createDrawer } from './drawer.js';
import { createEconomics } from './economics.js';
import { glyph } from './icons.js';
import { apiBaseFor, buildNav, loadProjects, parseHash, renderNav, viewOf } from './nav.js';
import { buildOverview, loadBoards, renderOverview } from './projects.js';
import { BAD_TOKEN, errorText, formatAddress,parseAddress, renderMenu, stoppedText, tabTitle } from './shell.js';

const MIN_GAP_MS = 1000;
const CHIPS = [['gate', 'Gate'], ['verifier', 'Verifier'], ['critic', 'Critic']];
const CHECK_GLYPHS = { PASS: 'ok', REJECT: 'rejected', skipped: 'skip' };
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

/** The page's clock in ms: `ctx.now` (ms), else the server's own time. */
const nowOf = (board, ctx) => ctx?.now ?? (ms(board.server_now) || Date.now());
const heading = (c) => `${c.issue ? `#${esc(c.issue)} ` : ''}${esc(c.title)}`;

/** The cost as an estimate, with markers for partial coverage and a refresh that failed or timed out. */
function costHtml(cost, refresh) {
  if (!cost) return '';
  if (cost.error) return `<span class="mark bad">cost unavailable: ${esc(cost.error)}</span>`;
  // null means unknown (no transcripts, or only unpriced models); a real 0 is still $0.0000.
  const known = typeof cost.usd === 'number' && Number.isFinite(cost.usd);
  const tip = `${known ? `$${cost.usd.toFixed(4)}` : 'no price known'} · estimate${cost.as_of ? ` · prices as of ${cost.as_of}` : ''}`;
  const out = [`<span class="cost" title="${esc(tip)}">${known ? `~$${cost.usd.toFixed(2)}` : 'cost unknown'}</span>`];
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

/** The card's glyph and its one live line: `[kind, accessible name, text]`. */
function liveState(c) {
  const text = c.live?.text;
  if (c.state === 'waiting') return ['need', 'Needs you', text || (c.needs?.gate ? `Approve the ${c.needs.gate}` : 'Waiting for you')];
  if (c.state === 'pr') return ['pr', 'Needs your review', text || 'Review the pull request'];
  if (c.state === 'blocked' || c.state === 'failed') return ['blocked', 'Stopped', text || (c.needs?.reason ? `Stopped: ${c.needs.reason}` : 'Stopped')];
  if (c.live?.running > 0) return ['running', 'Running', text || 'Running'];
  if (c.live?.stale > 0) return ['quiet', 'No signal', text || 'No signal'];
  return ['idle', 'No agent running', text || 'No agent running'];
}

/** The checks of the card's current round (the last entry for its slice), each told apart by shape. */
function checksHtml(c) {
  const rounds = (c.chips || []).filter((x) => x.slice === c.slice);
  const current = rounds.at(-1) || (c.chips || []).at(-1);
  if (!current) return '';
  return CHIPS.map(([key, label]) => {
    const r = current[key]?.result || 'pending';
    const name = esc(`${key} ${r}`);
    return `<span class="chk ${esc(r)}" role="img" aria-label="${name}" title="${name}">${glyph(CHECK_GLYPHS[r] || 'wait')}${label}</span>`;
  }).join('');
}

const titleButton = (id, html) => `<button type="button" class="hit title" data-k="r-${esc(id)}">${html}</button>`;

/**
 * One card. The title is its only button, and covers it. `frac` is the run's place in the pipeline (0 to 1),
 * `selected` marks the card whose run is open.
 */
export function renderCard(c, now, { selected = false, frac } = {}) {
  const tags = [
    c.issue ? `<span>#${esc(c.issue)}</span>` : '',
    c.slices > 1 ? `<span class="tag">slice ${esc(c.slice)}/${esc(c.slices)}</span>` : '',
    c.round > 1 ? `<span class="tag">round ${esc(c.round)}</span>` : '',
    c.revision ? `<span class="tag">revision ${esc(c.revision)}</span>` : '',
  ].join('');
  const done = c.state === 'done';
  let live = '';
  let summary = '';
  if (!done) {
    const [kind, name, text] = liveState(c);
    live = `<div class="line live">${glyph(kind, name, frac)}<span class="msg">${esc(text)}</span></div>`;
    if (c.status_line?.text) summary = `<p class="sum" title="${esc(c.status_line.from)}">${esc(c.status_line.text)}</p>`;
  }
  return `<article class="card ${esc(c.state)}${selected ? ' sel' : ''}" data-run="${esc(c.id)}">
<div class="line">${done ? glyph('done', 'Done') : ''}${tags}<span class="r">${timeHtml(c, now)}</span></div>
${titleButton(c.id, esc(c.title))}
${live}${summary}
<div class="line meta">${done ? '' : checksHtml(c)}<span class="r">${costHtml(c.cost, c.cost_refresh)}</span></div></article>`;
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
      .map((r) => `<article class="card older-run" data-run="${esc(r.id)}">${titleButton(r.id, heading({ issue: r.issue, title: titleOf(r.task) }))}<div class="line">${costHtml(r.cost)}</div></article>`)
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
  const all = board.columns || [];
  const cols = all.map((col, i) => {
    const own = cards.filter((c) => c.column === col.id).map((c) => renderCard(c, now, { selected: c.id === ctx.selected, frac: (i + 0.5) / all.length })).join('\n');
    const body = own + (col.kind === 'done' ? older : '');
    // An empty column is a narrow rail, so the whole pipeline stays in sight.
    const rail = body ? '' : ` data-rail="1"${col.dimmed ? ' title="Skipped on every run"' : ''}`;
    return `<section class="col${col.dimmed ? ' dimmed' : ''}" data-col="${esc(col.id)}"${rail}>
<h3>${esc(col.label)} <span class="count">${esc(col.count)}</span>${col.role ? `<small>${esc(col.role)} · ${esc(col.model ?? '—')}</small>` : ''}</h3>
${body}</section>`;
  });
  const empty = !cards.length && !board.hidden_done ? '<p class="empty">No runs yet. Start one from Claude Code with /factory:run.</p>' : '';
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

const brand = (name) => `<h1><span class="mark-brand" aria-hidden="true"></span>${esc(name)}</h1>`;

/** The project name and the review queue, which the sidebar shows at its two ends. */
export function renderHead(board) {
  const queue = (board.cards || []).filter((c) => c.status === 'pr_open').length;
  return `${brand(board.repo)}
${board.review_queue_max === null || board.review_queue_max === undefined ? '' : `<span class="queue">review queue ${queue}/${esc(board.review_queue_max)}</span>`}`;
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
  drawColumns(regions.cols, board, ctx);
}

/** Redraws the columns; `ctx.focused` is the `data-k` that had focus, which the same run's title gets back. */
function drawColumns(el, board, ctx) {
  el.innerHTML = renderColumns(board, ctx);
  if (!ctx.focused) return;
  for (const node of el.querySelectorAll?.('[data-k]') || []) {
    if (node.dataset.k === ctx.focused) { node.focus({ preventScroll: true }); return; }
  }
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
 * `view` is `{board(b), run(detail), runError(id, msg), older(state), error(msg), live(text), closeDrawer()}` (`run`, `runError` and `older` are optional). After `stop()` it makes no request and draws nothing.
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
      let detail;
      try {
        detail = await api(`${apiBase}/runs/${encodeURIComponent(id)}`);
      } catch (e) {
        if (!view.runError) throw e;
        if (!stopped) view.runError(id, e.message);
        return;
      }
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
      source.onerror = () => {
        if (stopped) return;
        view.live('disconnected');
        // The stream does not say why. A restarted server refuses the old token, which only a request shows.
        loadProjects(api).catch((e) => { if (!stopped && e.message === BAD_TOKEN) view.error(e.message); });
      };
    },
    decide: async (run, gate, decision) => !stopped && decide({ apiBase, run, gate, decision, drafts, api, banner: (m) => view.error(m), refetch: refetch.poke, stopped: () => stopped }),
    /** Every run, however old: asked when the operator presses Show or Try again, and `quiet`ly to bring that list up to date. */
    async showOlder(quiet = false) {
      if (stopped || askingOlder) return;
      askingOlder = true;
      if (!quiet) view.older?.({ state: 'loading' });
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
  for (const id of ['head', 'menu', 'banner', 'needs', 'cols']) $(id).innerHTML = '';
  for (const id of ['error', 'stopped']) $(id).hidden = true;
}

/** The parts every view shares: the error bar, and the connection state in the sidebar and above the content. */
function showError(message) {
  $('error').textContent = errorText(message);
  $('error').hidden = !message;
  // A server that refuses the token is running: it did not stop.
  if (message === BAD_TOKEN) $('stopped').hidden = true;
}

/** `at` is when the shown content was made, or null before there is any. */
function showLive(state, at) {
  const lost = state === 'disconnected';
  $('live').textContent = lost ? 'Disconnected, retrying' : 'Live';
  $('stopped').textContent = lost && at !== null ? stoppedText(at) : '';
  $('stopped').hidden = !(lost && at !== null);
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
    close: econ.close,
    stop() { btn.removeEventListener('click', open); el.removeEventListener('click', click); el.removeEventListener('keydown', keys); econ.stop(); btn.hidden = true; },
  };
}

/**
 * Wires the DOM for one project's `apiBase`; returns `{ go, stop }`. `go(run)` opens or closes the panel to match the
 * address, `stop()` stops the view and clears what it drew.
 */
function mountProject(apiBase, name) {
  // The tab is named at once; the board brings the count.
  document.title = tabTitle(name, 0);
  const token = tokenOf();
  const project = projectOf(apiBase);
  const drafts = (window.factoryDrafts ||= {});
  const regions = { head: $('head'), banner: $('banner'), needs: $('needs'), cols: $('cols') };
  regions.cols.className = 'board';
  regions.cols.innerHTML = '<p class="empty">Loading runs</p>';
  $('title').textContent = 'Runs';
  let menu = renderMenu({ project });
  $('menu').innerHTML = menu;
  /** Writes the menu only when it changed, so a refetch does not take the keyboard focus from its link. */
  const drawMenu = (cards) => {
    const html = renderMenu({ project, cards });
    if (html === menu) return;
    const focused = document.activeElement?.dataset?.k === 'v-runs';
    $('menu').innerHTML = menu = html;
    if (focused) $('menu').querySelector?.('a')?.focus();
  };
  let [offset, ctl, last, older, selected, asked, asking] = [0, null, null, undefined, null, 0, false];
  const context = () => ({ apiBase, token, drafts, older, selected, focused: document.activeElement?.dataset?.k });
  const redraw = () => { if (last) drawColumns(regions.cols, last, { ...context(), now: Date.now() + offset }); };
  const showOlder = async (quiet) => {
    if (asking) return;
    [asking, asked] = [true, last?.hidden_done ?? 0];
    await ctl.showOlder(quiet);
    asking = false;
  };
  // True while the panel follows the address (Back, a reload): writing it then would add history entries.
  let following = false;
  /** Keeps the address, the selected card and the refetched run in step with the panel. */
  const setRun = (id) => {
    selected = id;
    if (id) ctl.openRun(id); else ctl.closeRun();
    const hash = formatAddress({ project, run: id });
    if (!following && location.hash !== hash) location.hash = hash;
    redraw();
  };
  const openRun = (id) => {
    if (id === selected) return;
    econ.close(); // it lies over the panel
    drawer.open(id);
    setRun(id);
  };
  const el = Object.assign(document.createElement('aside'), { id: 'drawer', className: 'drawer', hidden: true, tabIndex: -1 });
  el.setAttribute('aria-label', 'Run details');
  document.body.append(el);
  const econ = mountEconomics({ apiBase, api: makeApi(token, (url, init) => fetch(url, init)) });
  const drawer = createDrawer({
    apiBase, el, drafts, now: () => Date.now() + offset, onClose: () => setRun(null),
    api: makeApi(token, (url, init) => fetch(url, init)), keyOf: (run, gate) => draftKey(apiBase, run, gate),
    hold: () => shouldHoldRender(document.activeElement?.tagName),
  });
  const view = {
    board(board) {
      offset = ms(board.server_now) - Date.now();
      drawer.setColumns(board.columns);
      econ.refresh();
      last = board;
      paint(board, { ...context(), now: ms(board.server_now) }, regions, document.activeElement?.tagName);
      drawMenu(board.cards);
      document.title = tabTitle(board.repo, (board.cards || []).filter((c) => c.needs).length);
      // Another run left the board since the older runs were listed: it is missing from that list.
      if (older?.state === 'loaded' && board.hidden_done > asked) showOlder(true);
    },
    older(state) {
      older = state;
      redraw();
    },
    run: (detail) => drawer.show(detail),
    runError: (id, message) => drawer.fail(id, errorText(message)),
    error(message) { showError(message); drawer.note(errorText(message)); },
    live(state) { showLive(state, last ? ms(last.server_now) : null); },
    closeDrawer: () => { drawer.stop(); econ.stop(); },
  };
  ctl = createController({ apiBase, token, fetchFn: (url, init) => fetch(url, init), EventSourceCtor: EventSource, view, drafts, now: Date.now, setTimeout: (f, n) => setTimeout(f, n), clearTimeout: (t) => clearTimeout(t) });
  const click = (e) => {
    const b = e.target.closest?.('button[data-act]');
    if (b) ctl.decide(b.dataset.run, b.dataset.gate, b.dataset.act);
  };
  const type = (e) => { if (e.target.dataset?.key) drafts[e.target.dataset.key] = e.target.value; };
  const openCard = (e) => {
    if (e.target.closest?.('[data-older]')) { showOlder(false); return; }
    const card = e.target.closest?.('article.card[data-run]');
    if (!card) return;
    econ.close(); // also when the run is already open behind it
    openRun(card.dataset.run);
  };
  // The Runs item closes whatever lies over the board; its link changes the address.
  const toRuns = () => { econ.close(); drawer.close(); };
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
  $('menu').addEventListener('click', toRuns);
  for (const [name, fn] of [['click', click], ['click', tabs], ['input', type], ['keydown', onEscape]]) el.addEventListener(name, fn);
  // Timers tick locally from the server's clock; only the data moves on a refetch.
  const tick = setInterval(() => {
    for (const el of document.querySelectorAll('[data-since]')) el.textContent = duration(Date.now() + offset - ms(el.dataset.since));
    for (const el of document.querySelectorAll('[data-base]')) el.textContent = duration(Number(el.dataset.base) + Date.now() + offset - Number(el.dataset.at));
  }, 1000);
  const go = (run) => {
    // Costs lies over the board and the panel; an unchanged address (the project list refresh) leaves it open.
    if (run !== selected) econ.close();
    following = true;
    if (run) openRun(run);
    else drawer.close();
    following = false;
  };
  // The address may name a run already (a reload or a bookmark): ask for it with the first board.
  go(parseAddress(location.hash).run);
  ctl.start();
  return {
    go,
    uncover: () => econ.close(),
    stop() {
      clearInterval(tick);
      regions.needs.removeEventListener('click', click);
      regions.needs.removeEventListener('input', type);
      regions.cols.removeEventListener('click', openCard);
      $('menu').removeEventListener('click', toRuns);
      ctl.stop();
      el.remove();
      clearPage();
    },
  };
}

/** The All projects view: the project list and every project's board, redrawn on any project's change. */
function mountAll(onPayload) {
  const token = tokenOf();
  const main = $('cols');
  main.className = 'board all';
  main.innerHTML = '<p class="empty">Loading runs</p>';
  $('head').innerHTML = brand('All projects');
  $('title').textContent = 'All projects';
  $('menu').innerHTML = renderMenu({ all: true });
  document.title = tabTitle('All projects', 0);
  const econ = mountEconomics({ apiBase: apiBaseFor('central'), api: makeApi(token, (url, init) => fetch(url, init)), all: true });
  let at = null;
  const view = {
    board({ payload, boards }) {
      econ.refresh();
      at = ms(payload.server_now) || Date.now();
      document.title = tabTitle('All projects', Object.values(boards).flatMap((b) => b.cards || []).filter((c) => c.needs).length);
      // Draw first: onPayload may switch to a project, which stops this view and clears the page; the overview must never land in the project's area.
      main.innerHTML = renderOverview(buildOverview(payload.projects, boards, ms(payload.server_now) || Date.now()));
      onPayload(payload);
    },
    error: showError,
    live(state) { showLive(state, at); },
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
  return { go() {}, uncover: () => econ.close(), stop() { ctl.stop(); econ.stop(); clearPage(); } };
}

/** The page: draws the project list from the server's and keeps exactly one view mounted for the hash. */
async function boot() {
  const api = makeApi(tokenOf(), (url, init) => fetch(url, init));
  let [payload, key, view, drawn] = [null, null, null, ''];
  const route = () => {
    const model = buildNav(payload, parseHash(location.hash));
    const html = renderNav(model);
    if (html !== drawn) { $('nav').innerHTML = drawn = html; $('nav').hidden = !html; }
    const next = viewOf(model);
    if (next.key === key) { view.go(parseAddress(location.hash).run); return; }
    // A switch stops the old view first: its stream, timers, drawer and banner are gone before the new one starts.
    view?.stop();
    [key, view] = [next.key, next.all ? mountAll(setPayload) : mountProject(next.apiBase, model.items.find((i) => i.active)?.name)];
  };
  const setPayload = (p) => { payload = p; route(); };
  // If the list cannot be loaded the All view shows the error (single-project servers always answer).
  try { payload = await loadProjects(api); } catch { payload = { mode: 'central', projects: [] }; }
  route();
  const closeMenu = () => { $('app').className = 'app'; };
  window.addEventListener('hashchange', () => { closeMenu(); route(); });
  $('menu-btn').addEventListener('click', () => { $('app').className = $('app').className === 'app open' ? 'app' : 'app open'; });
  // A choice in the sidebar closes it even when the address stays the same, as do a tap outside and Escape.
  $('side').addEventListener('click', (e) => { if (e.target.closest?.('a,button')) closeMenu(); });
  $('scrim').addEventListener('click', closeMenu);
  // A project link goes to that project's board, also when the address already names it.
  $('nav').addEventListener('click', (e) => { if (e.target.closest?.('a')) view.uncover(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  $('nav').addEventListener('change', (e) => {
    if (e.target.matches?.('select.nav-select')) location.hash = e.target.value === 'all' ? '#all' : `#p=${e.target.value}`;
  });
  if (payload.mode !== 'single') setInterval(() => loadProjects(api).then(setPayload, () => {}), 15000);
}

if (typeof document !== 'undefined') boot();
