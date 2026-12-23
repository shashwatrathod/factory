// The board page. Plain browser JavaScript, no dependencies.
// Every request goes through `apiBase` (the plain api prefix in single-project mode, the per-project one in
// central mode); nothing below hard-codes a project route. The `render*` functions return HTML strings and escape everything they insert.
// DOM wiring starts only when `document` exists, so node tests can import this file.

import { duration, renderAgents, shownRuns } from './agents.js';
import { titleOf } from './board-model.js';
import { createDrawer } from './drawer.js';
import { createEconomics } from './economics.js';
import { cardState, glyph, needsOf } from './icons.js';
import { apiBaseFor, buildNav, loadProjects, parseHash, renderNav, viewOf } from './nav.js';
import { buildOverview, loadBoards, renderOverview } from './projects.js';
import { BAD_TOKEN, errorText, formatAddress,parseAddress, renderMenu, stoppedText, tabTitle } from './shell.js';

const MIN_GAP_MS = 1000;
// How often the Agents view asks again while something runs: a silent agent sends no stream message.
const AGENTS_EVERY_MS = 30000;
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

export { duration };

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
  const partial = known && cost.coverage !== 'full';
  // A cost under half a cent must not read as zero. A plus means at least: some usage was not recorded.
  const short = known ? `${cost.usd > 0 && cost.usd < 0.005 ? '<$0.01' : `~$${cost.usd.toFixed(2)}`}${partial ? '+' : ''}` : '$–';
  const said = known ? `${short.replace(/^~|\+$/g, '')}${partial ? ' or more' : ''}` : 'cost unknown';
  const tip = known
    ? `$${cost.usd.toFixed(4)} · estimate${cost.as_of ? ` · prices as of ${cost.as_of}` : ''}${partial ? ' · partial: some usage was not recorded' : ''}`
    : 'cost unknown';
  const out = [`<span class="cost" role="img" aria-label="${esc(known ? `about ${said}` : said)}" title="${esc(tip)}">${esc(short)}</span>`];
  if (refresh && ['timeout', 'failed'].includes(refresh.state)) {
    const why = ['may be out of date', refresh.error].filter(Boolean).join(' · ');
    out.push(`<span class="mark stale" role="img" aria-label="possibly out of date" title="${esc(why)}">old</span>`);
  }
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

/**
 * The checks of the card's current round (the last entry for its slice), as icons told apart by shape; a rejected
 * one also shows its name. Nothing until one passed or was rejected.
 */
function checksHtml(c) {
  const rounds = (c.chips || []).filter((x) => x.slice === c.slice);
  const current = rounds.at(-1) || (c.chips || []).at(-1);
  if (!CHIPS.some(([key]) => ['PASS', 'REJECT'].includes(current?.[key]?.result))) return '';
  const icons = CHIPS.map(([key, label]) => {
    const r = current[key]?.result || 'pending';
    const name = esc(`${key} ${r}`);
    return `<span class="chk ${esc(r)}" role="img" aria-label="${name}" title="${name}">${glyph(CHECK_GLYPHS[r] || 'wait')}${r === 'REJECT' ? label : ''}</span>`;
  }).join('');
  return `<span class="checks">${icons}</span>`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function startedOn(t) {
  const d = new Date(t || NaN);
  return Number.isNaN(d.getTime()) ? '' : `Started ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** The server cuts a title at 60 characters, sometimes inside a word: that word, or part of one, is dropped. */
const wholeWords = (title) => String(title ?? '').replace(/[\s,;:]+[^\s,;:]*…$/, '…');

const titleButton = (id, html) => `<button type="button" class="hit title" data-k="r-${esc(id)}">${html}</button>`;

/** A card's state row: its glyph and what is happening or what the operator must do. */
function stateHtml(c, frac) {
  let [kind, name, text] = cardState(c);
  let tip = '';
  if (c.state === 'done') text = 'Done';
  // The reason has the detail row to itself.
  else if (kind === 'blocked') text = 'Stopped';
  else if (c.state === 'waiting' && !c.live?.text && !c.needs?.gate) [text, tip] = ['Answer or resume', text];
  return `<span class="line live ${kind}"${tip ? ` title="${esc(tip)}"` : ''}>${glyph(kind, name, frac)}<span class="msg">${esc(text)}</span></span>`;
}

/** The one line under the title: why the run stopped, else its latest summary. */
function detailHtml(c) {
  const reason = ['blocked', 'failed'].includes(c.state) ? c.needs?.reason : null;
  const { text, from } = c.status_line || {};
  const line = reason || text || 'Nothing reported yet';
  const tip = !reason && text && from ? `${text} · from ${from}` : line;
  return `<p class="sum" title="${esc(tip)}">${esc(line)}</p>`;
}

/**
 * One card: state, title, one line of detail (none when done) and a footer. The title is its only button, and covers
 * it. `frac` is the run's place in the pipeline (0 to 1), `selected` marks the card whose run is open.
 */
export function renderCard(c, now, { selected = false, frac } = {}) {
  const done = c.state === 'done';
  const ids = done ? '' : [
    c.issue ? `#${c.issue}` : '',
    c.slices > 1 ? `slice ${c.slice}/${c.slices}` : '',
    c.round > 1 ? `round ${c.round}` : '',
    c.revision ? `revision ${c.revision}` : '',
  ].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join(' · ');
  return `<article class="card ${esc(c.state)}${selected ? ' sel' : ''}" data-run="${esc(c.id)}">
<div class="line">${stateHtml(c, frac)}<span class="r">${timeHtml(c, now)}</span></div>
${titleButton(c.id, esc(wholeWords(c.title)))}
${done ? '' : detailHtml(c)}
<div class="line foot"><span class="ids">${ids || esc(startedOn(c.started))}</span>${done ? '' : checksHtml(c)}<span class="r">${costHtml(c.cost, c.cost_refresh)}</span></div></article>`;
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

const GROUPS = [['gate', 'Approvals'], ['answer', 'Questions'], ['blocked', 'Stopped'], ['pr', 'Pull requests']];

/** The cards that need the operator, in the Inbox's order: by group, newest first as the board sends them. */
export const inboxOrder = (cards) => GROUPS.flatMap(([kind]) => (cards || []).filter((c) => needsOf(c)?.kind === kind));

function needHtml(c, ctx) {
  const n = needsOf(c);
  const [kind, name, ask] = cardState({ ...c, live: null });
  let where = '';
  if (n.kind === 'pr') {
    const link = https(n.url);
    where = link ? `<a data-k="g-${esc(c.id)}" href="${esc(link)}" target="_blank" rel="noreferrer">Open on GitHub</a>`
      : [n.url, n.command].filter(Boolean).map((t) => `<code>${esc(t)}</code>`).join(' ');
  }
  return `<article class="irow${c.id === ctx.selected ? ' on' : ''}" data-need="${esc(c.id)}">
<div class="line">${glyph(kind, name)}<span class="ask ${kind}">${esc(ask)}</span>${c.issue ? `<span class="r">#${esc(c.issue)}</span>` : ''}</div>
<button type="button" class="hit title" data-k="i-${esc(c.id)}">${esc(c.title)}</button>
${c.status_line?.text ? `<p class="sum">${esc(c.status_line.text)}</p>` : ''}${where ? `<div class="line">${where}</div>` : ''}</article>`;
}

/** The Inbox list: every card that has a `needs`, or what will show up here. */
export function renderNeeds(board, ctx = {}) {
  const list = inboxOrder(board.cards);
  if (!list.length) return '<div class="none"><b>Nothing needs you</b><p class="empty">Approvals, stopped runs and pull requests to review show up here.</p></div>';
  const groups = GROUPS.map(([kind, label]) => {
    const own = list.filter((c) => needsOf(c).kind === kind);
    return own.length ? `<h3 class="group">${label}</h3>\n${own.map((c) => needHtml(c, ctx)).join('\n')}` : '';
  }).filter(Boolean);
  return `<h2 class="inbox-head">Needs you (${list.length})</h2>\n${groups.join('\n')}`;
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

/** A re-render would take the focus from a comment being typed, so the Inbox list and the panel wait. */
export const shouldHoldRender = (tag) => String(tag || '').toUpperCase() === 'TEXTAREA';

/** Draws a board into `regions` ({head, banner, needs, cols}); `activeTag` is the focused element's tag name. */
export function paint(board, ctx, regions, activeTag) {
  regions.head.innerHTML = renderHead(board);
  regions.banner.innerHTML = renderBanner(board);
  if (!shouldHoldRender(activeTag)) {
    const k = keptIn(regions.needs, ctx.active, ctx.focused);
    regions.needs.innerHTML = renderNeeds(board, ctx);
    refocus(regions.needs, k);
  }
  drawColumns(regions.cols, board, ctx);
}

/**
 * The `data-k` to give back after `el` is redrawn: `k` only when the focused element `active` is inside it. The run
 * panel's rows carry the same ones as the rows behind it.
 */
const keptIn = (el, active, k) => (!el.contains || el.contains(active) ? k : undefined);

/** Gives the focus to the element with this `data-k`, when there is one. */
function refocus(el, k) {
  if (!k) return;
  for (const node of el.querySelectorAll?.('[data-k]') || []) {
    if (node.dataset.k === k) { node.focus({ preventScroll: true }); return; }
  }
}

/**
 * Redraws the columns, or with `ctx.agents` (the run details) the Agents view. `ctx.focused` is the `data-k` that had
 * focus, which the same control gets back.
 */
function drawColumns(el, board, ctx) {
  const k = keptIn(el, ctx.active, ctx.focused);
  el.innerHTML = ctx.agents ? renderAgents(board, { runs: ctx.agents, now: nowOf(board, ctx) }) : renderColumns(board, ctx);
  refocus(el, k);
}

/**
 * Brings the children of `from` up to those of `to` by changing only text and attributes, so buttons, focus,
 * selection and tooltips stay. False when the two differ in shape.
 */
export function morph(from, to) {
  const [a, b] = [from.childNodes, to.childNodes];
  if (a.length !== b.length) return false;
  return [...a].every((x, i) => {
    const y = b[i];
    if (x.nodeName !== y.nodeName) return false;
    if (x.nodeType !== 1) {
      if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue;
      return true;
    }
    for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
    for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
    return morph(x, y);
  });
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
 * `sent(answer)` and `refused(message)` let the panel say what happened beside the comment box.
 */
export async function decide({ apiBase, run, gate, decision, version, drafts, api, banner, refetch, stopped = () => false, sent = () => {}, refused = () => {} }) {
  const key = draftKey(apiBase, run, gate);
  const comment = drafts[key] || '';
  const fail = (message) => { banner(message); refused(message); return false; };
  if (decision === 'reject' && !comment.trim()) return fail('Write a comment saying what to change, then press Request changes.');
  let answer;
  try {
    answer = await api(`${apiBase}/gates/${encodeURIComponent(run)}/${encodeURIComponent(gate)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision, comment, version }),
    });
  } catch (e) {
    return !stopped() && fail(e.message);
  }
  if (stopped()) return false;
  delete drafts[key];
  banner('');
  sent(answer);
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
 * A view with `wants()` (run ids) gets `agentRun(id, {detail} | {error})` for each after every board.
 * `load(api)` replaces the board fetch (the All-projects view loads the project list and every board).
 */
export function createController({ apiBase, token = '', fetchFn, EventSourceCtor, view, drafts, now, setTimeout: later, clearTimeout: cancel, load }) {
  const api = makeApi(token, fetchFn);
  let [stopped, source, askingOlder] = [false, null, false];
  const runOf = async (id) => {
    try { return { detail: await api(`${apiBase}/runs/${encodeURIComponent(id)}`) }; } catch (e) { return { error: e.message, cause: e }; }
  };
  // What this refresh already asked for, so the open run is not asked twice.
  let got = new Map();
  const refetch = createRefetcher({
    apiBase, now, setTimeout: later, clearTimeout: cancel,
    fetchBoard: async () => {
      got = new Map();
      const board = await (load ? load(api) : api(`${apiBase}/board`));
      if (stopped) return;
      view.board(board);
      view.error('');
      await Promise.all((view.wants?.() || []).map(async (id) => {
        const out = await runOf(id);
        got.set(id, out);
        if (!stopped) view.agentRun(id, out);
      }));
    },
    fetchRun: async (id) => {
      const { detail, error, cause } = got.get(id) ?? await runOf(id);
      if (cause) {
        if (!view.runError) throw cause;
        if (!stopped) view.runError(id, error);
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
    // `view.banner` shows a refusal above the page only: the panel already says it beside the box.
    decide: async (run, gate, decision, told = {}) => !stopped && decide({ apiBase, run, gate, decision, drafts, api, banner: (m) => (view.banner || view.error)(m), refetch: refetch.poke, stopped: () => stopped, ...told }),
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
    /** `now` is false while a board is being drawn: the run is then fetched right after it. */
    openRun(id, now = true) { refetch.watch(id); if (now) refetch.poke(); },
    closeRun() { refetch.watch(null); },
    /** The view wants more than it has: refetch, within the same limit as a change. */
    refresh: () => { if (!stopped) refetch.poke(); },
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
  $('split').className = 'split';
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
 * Wires the DOM for one project's `apiBase`; returns `{ go, stop }`. `go({view, run})` shows the view and opens or
 * closes the panel to match the address, `stop()` stops the view and clears what it drew.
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
  regions.needs.innerHTML = '<p class="empty">Loading runs</p>';
  // The view shown, and the run the address last named.
  let [current, addressed] = ['runs', null];
  let menu = '';
  /** Writes the menu only when it changed, so a refetch does not take the keyboard focus from its link. */
  const drawMenu = () => {
    if (down) return; // made up on release
    const html = renderMenu({ project, cards: last?.cards, view: current });
    if (html === menu) return;
    const k = document.activeElement?.dataset?.k;
    $('menu').innerHTML = menu = html;
    if (k?.startsWith('v-')) $('menu').querySelector?.(`[data-k="${k}"]`)?.focus();
  };
  const drawView = () => {
    $('title').textContent = { inbox: 'Inbox', agents: 'Agents', runs: 'Runs' }[current];
    $('split').className = current === 'inbox' ? 'split inbox' : 'split';
    regions.cols.className = current === 'agents' ? 'board agents' : 'board';
    drawMenu();
  };
  let [offset, ctl, last, older, selected, asked, asking] = [0, null, null, undefined, null, 0, false];
  // The Agents view's run details; and the run and `data-k` of the control there that opened the panel.
  const details = new Map();
  let opener = [];
  // A repaint was held back: the Inbox list's while a comment was typed, any while the pointer was down.
  let [owed, down] = [false, false];
  const context = () => ({ apiBase, token, drafts, older, selected, agents: current === 'agents' ? details : null, active: document.activeElement, focused: document.activeElement?.dataset?.k });
  const draw = (at) => {
    // An answer must not replace what is being pressed: the click would be lost.
    if (down) { owed = true; return; }
    const tag = document.activeElement?.tagName;
    owed = shouldHoldRender(tag);
    paint(last, { ...context(), now: at }, regions, tag);
  };
  const redraw = () => { if (last) draw(Date.now() + offset); };
  const showOlder = async (quiet) => {
    if (asking) return;
    [asking, asked] = [true, last?.hidden_done ?? 0];
    await ctl.showOlder(quiet);
    asking = false;
  };
  // `following` while the panel follows the address (Back, a reload) or the Inbox picks for itself: writing the
  // address then would add history entries. `switching` while a view change closes the panel.
  let [following, switching] = [false, false];
  const phone = window.matchMedia?.('(max-width: 760px)');
  /** In the Inbox of a wide screen the panel sits beside the list; else it lies over the right side. */
  const inline = () => current === 'inbox' && !phone?.matches;
  const el = Object.assign(document.createElement('aside'), { id: 'drawer', className: 'drawer', hidden: true, tabIndex: -1 });
  el.setAttribute('aria-label', 'Run details');
  // Appending it where it already is would load a shown page again.
  const place = () => {
    const parent = inline() ? $('split') : document.body;
    if (el.parentNode !== parent) parent.append(el);
  };
  /** Keeps the address, the selected row and the refetched run in step with the panel. */
  const setRun = (id, fetchNow = true) => {
    selected = id;
    if (id) ctl.openRun(id, fetchNow); else ctl.closeRun();
    const hash = formatAddress({ project, view: current, run: id });
    if (!following && location.hash !== hash) {
      location.hash = hash;
      addressed = id;
    }
    redraw();
  };
  const show = (id, fetchNow) => {
    place();
    drawer.open(id, { inline: inline(), tab: current === 'inbox' ? 'auto' : 'agents' });
    setRun(id, fetchNow);
  };
  const openRun = (id) => {
    if (id === selected) return;
    econ.close(); // it lies over the panel
    show(id);
  };
  /** The Inbox beside the list is never empty while something waits. What is selected stays. */
  const selectFirst = (fetchNow) => {
    const first = !selected && inline() && last && inboxOrder(last.cards)[0];
    if (!first) return;
    const was = following;
    following = true;
    show(first.id, fetchNow);
    following = was;
  };
  /** The panel was closed by the operator or by Back: the focus goes back to what opens this run. */
  const closed = () => {
    const id = selected;
    setRun(null);
    const from = current === 'agents' && opener[0] === id ? opener[1] : `${current === 'inbox' ? 'i' : 'r'}-${id}`;
    if (!switching && id) refocus(current === 'inbox' ? regions.needs : regions.cols, from);
  };
  place();
  const econ = mountEconomics({ apiBase, api: makeApi(token, (url, init) => fetch(url, init)) });
  const drawer = createDrawer({
    apiBase, el, drafts, now: () => Date.now() + offset, onClose: closed,
    api: makeApi(token, (url, init) => fetch(url, init)), keyOf: (run, gate) => draftKey(apiBase, run, gate),
    hold: () => down || shouldHoldRender(document.activeElement?.tagName),
  });
  // When the board was last asked for or received, and whether the stream is lost.
  let [fetched, lost] = [Date.now(), false];
  /** Each second in the Agents view while a run is running: ages and bars move on, and every 30s it asks again. */
  const advance = () => {
    if (current !== 'agents' || !last?.cards?.some((c) => c.status === 'running')) return;
    if (Date.now() - fetched >= AGENTS_EVERY_MS) {
      fetched = Date.now();
      ctl.refresh();
    }
    if (lost) return; // what is shown says when it was shown
    const html = renderAgents(last, { runs: details, now: Date.now() + offset });
    if (regions.cols.childNodes) {
      const next = document.createElement('template');
      next.innerHTML = html;
      if (morph(regions.cols, next.content)) return;
      if (down) return; // a redraw would replace the button under the pointer
    }
    const k = keptIn(regions.cols, document.activeElement, document.activeElement?.dataset?.k);
    regions.cols.innerHTML = html;
    refocus(regions.cols, k);
  };
  const view = {
    board(board) {
      fetched = Date.now();
      offset = ms(board.server_now) - Date.now();
      drawer.setColumns(board.columns);
      econ.refresh();
      last = board;
      selectFirst(false);
      draw(ms(board.server_now));
      drawMenu();
      document.title = tabTitle(board.repo, inboxOrder(board.cards).length);
      // Another run left the board since the older runs were listed: it is missing from that list.
      if (older?.state === 'loaded' && board.hidden_done > asked) showOlder(true);
    },
    older(state) {
      older = state;
      redraw();
    },
    wants: () => (current === 'agents' && last ? shownRuns(last).map((c) => c.id) : []),
    agentRun(id, { detail, error }) {
      if (current !== 'agents') return;
      // A failure keeps what was shown; the next change asks again.
      details.set(id, detail ? { detail } : { ...details.get(id), error: errorText(error) });
      redraw();
    },
    run: (detail) => drawer.show(detail),
    runError: (id, message) => drawer.fail(id, errorText(message)),
    error(message) { showError(message); drawer.note(errorText(message)); },
    banner: showError,
    live(state) {
      lost = state === 'disconnected';
      showLive(state, last ? ms(last.server_now) : null);
    },
    closeDrawer: () => { drawer.stop(); econ.stop(); },
  };
  ctl = createController({ apiBase, token, fetchFn: (url, init) => fetch(url, init), EventSourceCtor: EventSource, view, drafts, now: Date.now, setTimeout: (f, n) => setTimeout(f, n), clearTimeout: (t) => clearTimeout(t) });
  const click = (e) => {
    const b = e.target.closest?.('button[data-act]');
    if (!b) return;
    const { run, gate, act } = b.dataset;
    if (drawer.unread(run, gate)) {
      drawer.refused(run, 'The current version of this document has not loaded here. Read it in the Documents tab (press Reload if offered), then decide again.');
      ctl.refresh();
      return;
    }
    const version = drawer.version(run, gate);
    if (!drawer.sending(run)) return; // one decision at a time
    const refused = (m) => {
      drawer.refused(run, errorText(m));
      if (/document changed/.test(m)) ctl.refresh(); // a changed file moves no run file, so no message says so
    };
    ctl.decide(run, gate, act, { version, sent: (answer) => drawer.decided(run, gate, act, !!answer?.resumed), refused });
  };
  const pick = (e) => {
    if (e.target.closest?.('a')) return; // a pull request's own link
    const row = e.target.closest?.('[data-need]');
    if (!row) return;
    econ.close();
    openRun(row.dataset.need);
  };
  const type = (e) => { if (e.target.dataset?.key) drafts[e.target.dataset.key] = e.target.value; };
  /** In the Agents view a run's title opens the run, a row opens that agent in it. */
  const pickAgent = (e) => {
    const row = e.target.closest?.('li[data-agent]');
    const hit = row || e.target.closest?.('[data-open]');
    if (!hit) return;
    const id = row ? row.dataset.run : hit.dataset.open;
    opener = [id, row ? `a-${id}-${row.dataset.agent}` : `r-${id}`];
    econ.close();
    openRun(id);
    drawer.show(details.get(id)?.detail); // what the view has, until the panel's own refetch
    if (row) drawer.openAgent(row.dataset.agent);
    else drawer.click({ back: '1' }); // the run is already open on one of its agents
  };
  const openCard = (e) => {
    if (current === 'agents') { pickAgent(e); return; }
    if (e.target.closest?.('[data-older]')) { showOlder(false); return; }
    const card = e.target.closest?.('article.card[data-run]');
    if (!card) return;
    econ.close(); // also when the run is already open behind it
    openRun(card.dataset.run);
  };
  // A sidebar item closes Costs. The link of the view shown also closes a panel lying over it; beside the Inbox list
  // the picked run stays. Another view's link changes the address, which does the rest.
  const toView = (e) => {
    econ.close();
    const link = e.target.closest?.('a');
    const k = link?.dataset?.k;
    if (!link || (k !== undefined && k !== `v-${current}`)) return;
    if (inline()) { e.preventDefault?.(); return; }
    switching = true; // the focus stays on the link
    drawer.close();
    switching = false;
  };
  const tabs = (e) => {
    const b = e.target.closest?.('[data-tab],[data-files],[data-log],[data-close],[data-agent],[data-back],[data-task],[data-containers],[data-refresh],[data-expand],[data-copy],[data-sec],[data-view],[data-reload]');
    if (b) drawer.click(b.dataset);
  };
  // Beside the Inbox list the panel is part of the page: there is nothing to close.
  const onEscape = (e) => { if (e.key === 'Escape' && !inline()) drawer.close(); };
  // What was held back is made up once the comment box loses the focus, or the pointer is released. A press must
  // land first, or the redraw would replace the button under the pointer.
  const makeUp = () => {
    drawer.resume();
    drawMenu();
    if (owed) redraw();
  };
  const press = () => { down = true; };
  const release = () => { down = false; setTimeout(makeUp, 0); };
  const blurred = () => setTimeout(() => { if (!down) makeUp(); }, 0);
  const POINTER = [['pointerdown', press], ['pointerup', release], ['pointercancel', release], ['contextmenu', release]];
  for (const [name, fn] of POINTER) window.addEventListener(name, fn);
  /** The window crossed the narrow width: the panel moves beside the list or over it. */
  const resize = () => {
    if (current === 'inbox' && selected) {
      // Narrow shows the list first, unless the address names the run.
      if (!inline() && addressed !== selected) { switching = following = true; drawer.close(); switching = following = false; return; }
      place();
      drawer.setInline(inline());
    } else {
      place();
      selectFirst();
    }
  };
  phone?.addEventListener?.('change', resize);
  regions.needs.addEventListener('click', pick);
  regions.cols.addEventListener('click', openCard);
  $('menu').addEventListener('click', toView);
  for (const [name, fn] of [['click', click], ['click', tabs], ['input', type], ['keydown', onEscape], ['focusout', blurred]]) el.addEventListener(name, fn);
  // Timers tick locally from the server's clock; only the data moves on a refetch.
  const tick = setInterval(() => {
    for (const el of document.querySelectorAll('[data-since]')) el.textContent = duration(Date.now() + offset - ms(el.dataset.since));
    for (const el of document.querySelectorAll('[data-base]')) el.textContent = duration(Number(el.dataset.base) + Date.now() + offset - Number(el.dataset.at));
    advance();
  }, 1000);
  const go = ({ view: next, run }) => {
    const switched = next !== current;
    // An unchanged address (the project list refresh) changes nothing, and leaves Costs open.
    if (!switched && run === addressed) return;
    if (switched || run !== selected) econ.close();
    following = true;
    if (switched) {
      switching = true;
      drawer.close();
      switching = false;
      current = next;
      place();
      drawView();
      // The first fetch is on its way already; later the view's runs have to be asked for.
      if (next === 'agents' && last) ctl.refresh();
    }
    addressed = run;
    if (run) openRun(run);
    else {
      drawer.close();
      selectFirst();
    }
    following = false;
    redraw();
  };
  // The address may name a run already (a reload or a bookmark): ask for it with the first board.
  drawView();
  go(parseAddress(location.hash));
  ctl.start();
  return {
    go,
    uncover: () => econ.close(),
    stop() {
      clearInterval(tick);
      phone?.removeEventListener?.('change', resize);
      regions.needs.removeEventListener('click', pick);
      regions.cols.removeEventListener('click', openCard);
      $('menu').removeEventListener('click', toView);
      for (const [name, fn] of POINTER) window.removeEventListener?.(name, fn);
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
      document.title = tabTitle('All projects', inboxOrder(Object.values(boards).flatMap((b) => b.cards || [])).length);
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
    if (next.key === key) { view.go(parseAddress(location.hash)); return; }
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
