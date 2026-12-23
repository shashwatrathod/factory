// The run drawer: Agents, Documents, Gates, Cost and Log for one run. Plain browser JavaScript, no dependencies.
// The `render*` functions return HTML strings and escape everything they insert; `createDrawer` is the only part
// that touches an element, and only the one it is given. Every request is built from `apiBase`.
// markdown.js is only needed for the Documents tab, so it is never imported statically (a failed static import
// would stop the whole board): `loadMarkdown` fetches it on demand.

import { agentRows, differs, duration } from './agents.js';
import { ASK, cardState, glyph, needsOf } from './icons.js';

export { duration };

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);
const ms = (t) => Date.parse(t);
const TABS = [['agents', 'Agents'], ['documents', 'Documents'], ['gates', 'Gates'], ['cost', 'Cost'], ['log', 'Log']];
const FEED = 150;
const STATE_CLASS = { running: 'run', done: 'pass', stale: 'amber' };
const COMPARE = [['arch/approach-', 'compare approaches'], ['arch/critique-', 'compare critiques']];

// A null usd is unknown (no transcripts, or an unpriced model); only a real 0 is $0.0000.
const money = (n) => (typeof n === 'number' && Number.isFinite(n) ? `$${n.toFixed(4)}` : 'unknown');
const chip = (text, cls = '') => `<span class="chip${cls ? ` ${cls}` : ''}">${esc(text)}</span>`;
const resultClass = (r) => (r === 'PASS' ? 'pass' : r === 'REJECT' ? 'rej' : 'pend');
const nowOf = (ui) => (typeof ui.now === 'function' ? ui.now() : ui.now ?? Date.now());
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>\n${rows.join('\n')}</tbody></table></div>`;

/** The drawer's own state: what the operator chose, kept across re-renders. */
export const newUi = (over = {}) => ({ tab: 'agents', files: [], gateSeen: null, log: null, logText: null, texts: {}, view: {}, auto: {}, viewGate: null, frame: null, shown: {}, seen: {}, warned: {}, scroll: 0, note: '', failed: '', drafts: {}, columns: [], agent: null, agentData: null, fullTask: false, containers: null, inline: false, wide: false, sec: {}, sending: false, refusal: '', decided: null, copied: false, ...over });

// ---- documents ---------------------------------------------------------------------------------

// A repository document's name carries this, so it cannot be taken for a run file with the same path.
const REPO = 'repo:';
const htmlOf = (name) => name.replace(/\.md$/, '.html');
const bare = (name) => (name.startsWith(REPO) ? name.slice(REPO.length) : name);

/** The page URL of a document's HTML version, or null. */
function pageOf(d, name) {
  const pages = (name.startsWith(REPO) ? d.repository?.pages : d.pages) || {};
  const url = pages[htmlOf(bare(name))];
  return typeof url === 'string' && url.startsWith('/page/') ? url : null;
}

/** The Markdown names, plus the pages that have none. */
const withPages = (md, pages) => {
  const alone = Object.keys(pages || {}).filter((p) => !md.includes(p.replace(/\.html$/, '.md')));
  return alone.length ? [...md, ...alone].sort() : md;
};

/**
 * Which documents to show: a newly pending gate's artifact is chosen once per
 * run/gate/requested key; otherwise the selection stays while its file exists; the default is ARCHITECTURE.md,
 * else the first document of the run. `compare` lists the groups that get a compare button.
 */
export function pickDocs(d, ui = {}) {
  const list = withPages((d.artifacts || []).filter((f) => f.endsWith('.md')), d.pages);
  const repo = withPages(d.repository?.files || [], d.repository?.pages).map((f) => REPO + f);
  let [files, gateSeen] = [ui.files || [], ui.gateSeen ?? null];
  const waiting = d.status === 'awaiting_human' && (d.gates || []).find((g) => g.status === 'pending');
  const key = waiting && `${d.id}/${waiting.name}/${waiting.requested}`;
  // An HTML gate document is listed under its Markdown when there is one.
  const named = waiting && (list.includes(waiting.artifact) ? waiting.artifact : waiting.artifact?.replace(/\.html$/, '.md'));
  if (key && key !== gateSeen && list.includes(named)) [files, gateSeen] = [[named], key];
  // A page chosen alone is listed under its Markdown once that appears.
  files = files.map((f) => (list.includes(f) || repo.includes(f) || !f.endsWith('.html') ? f : f.replace(/\.html$/, '.md')));
  if (!files.some((f) => list.includes(f) || repo.includes(f))) files = list.length ? [list.find((f) => /^arch\/ARCHITECTURE\.(md|html)$/.test(f)) || list[0]] : [];
  const compare = COMPARE.map(([prefix, label]) => ({ label, files: list.filter((f) => f.startsWith(prefix) && f.endsWith('.md')) })).filter((c) => c.files.length > 1);
  return { list, repo, files, gateSeen, compare };
}

/** The view of a document: what the operator pressed, else what was decided when it was last opened. */
const viewOf = (d, f, ui) => ui.view?.[f] ?? ui.auto?.[f] ?? (d.outdated?.includes(f) ? 'md' : 'html');

/** The page URL to show in the frame: one document, with an HTML version, in the HTML view. */
const framedUrl = (d, files, ui) => (files.length === 1 && viewOf(d, files[0], ui) !== 'md' ? pageOf(d, files[0]) : null);

// The run documents that should have an HTML version when the format asks for HTML.
const PAIRED = ['arch/ARCHITECTURE.md', 'arch/ADR.md', 'spec/SPEC.md'];

/**
 * Decides which view a document with a page opens in: the Markdown when the page is older. The decision stands
 * through live updates, so they never swap what is being read; Reload, choosing a document, coming back to the tab
 * and a newly requested gate decide again. The operator's own HTML or Markdown press (`ui.view`) is never changed.
 */
function chooseViews(d, sel, ui) {
  const gate = gateOf(d);
  const key = gate && `${gate.name}/${gate.requested}`;
  if (key && key !== ui.viewGate) [ui.viewGate, ui.auto] = [key, {}];
  ui.auto ??= {};
  for (const f of sel.files) {
    // A page that was on screen alone stays on screen once its Markdown appears.
    const alone = ui.files?.includes(htmlOf(f)) && f.endsWith('.md');
    // Without a page the Markdown is what is read, so a first page arriving live does not take its place.
    ui.auto[f] ||= !pageOf(d, f) || (!alone && d.outdated?.includes(f)) ? 'md' : 'html';
  }
}

/** Why a run document shows as Markdown, when that needs saying. */
function noteOf(d, f) {
  if (f.startsWith(REPO)) return '';
  const url = pageOf(d, f);
  const note = url ? d.outdated?.includes(f) && 'The HTML version is older than the Markdown; showing the Markdown.'
    : PAIRED.includes(f) && ['markdown+html', 'html'].includes(d.documents?.format) && 'No HTML version of this document; showing the Markdown.';
  return note ? `<p class="notice">${note}</p>` : '';
}

const gateOf = (d) => (d.gates || []).find((g) => g.status === 'pending');

/**
 * Fetches documents from `<apiBase>/runs/:id/artifact`. Never throws: a file that cannot be read is `{ error }`.
 */
export async function loadTexts(api, apiBase, id, files) {
  const out = {};
  await Promise.all(files.map(async (f) => {
    try {
      const query = f.startsWith(REPO) ? 'doc' : 'path';
      out[f] = { text: String(await api(`${apiBase}/runs/${encodeURIComponent(id)}/artifact?${query}=${encodeURIComponent(bare(f))}`)) };
    } catch (e) {
      out[f] = { error: e.message };
    }
  }));
  return out;
}

let loaded = null;
/**
 * The markdown renderer from markdown.js, or null when it cannot be loaded.
 * The attempt is made once per page.
 */
export const loadMarkdown = () => (loaded ??= import('./markdown.js').then((m) => m.markdown, () => null));

/**
 * `render` is markdown.js's function (it escapes first; links other than https:// are reduced to their text),
 * or null: the text is then shown escaped and preformatted. Undefined means the renderer is still loading.
 */
const markup = (text, render) => (render
  ? `<div class="md">${render(text).replace(/<a href="(?!https:\/\/)[^"]*"[^>]*>(.*?)<\/a>/g, '$1')}</div>`
  : `<pre class="plain">${esc(text)}</pre>`);

/**
 * The state of the shown page: `src` is what the frame loaded and `version` the gate version that went with it.
 * A live update never changes either; only choosing another document or pressing Reload loads again.
 */
function frameOf(d, ui, doc, url) {
  const gate = gateOf(d);
  const current = gate && htmlOf(gate.artifact || '') === htmlOf(doc) ? d.versions?.[gate.name] : undefined;
  const path = (u) => u.split('?')[0];
  // A page older than the Markdown that is up for approval: the version covers text this page does not show.
  const newer = !!d.outdated?.includes(doc);
  const behind = newer && !gate?.artifact?.endsWith('.html');
  let f = ui.frame;
  if (!f || htmlOf(f.doc) !== htmlOf(doc) || path(f.src) !== path(url)) f = ui.frame = { doc, src: url, version: current, gate: current === undefined ? null : gate.name, behind };
  else if (f.src === url && current !== undefined && f.gate !== gate.name) Object.assign(f, { version: current, gate: gate.name, behind });
  f.stale = f.src !== url || (f.gate !== null && current !== undefined && f.version !== current);
  // What was behind when it loaded stays so until it loads again, whatever the files say now.
  f.older = newer || f.behind;
  return f;
}

const SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads';
const fileName = (doc) => htmlOf(bare(doc)).split('/').pop();
const frameHtml = (f) => `<div class="framebox"><small>${esc(fileName(f.doc))}</small><iframe sandbox="${SANDBOX}" title="${esc(fileName(f.doc))}" src="${esc(f.src)}"></iframe></div>`;

/** The Documents tab, and the page to put in a frame below it (null for Markdown). */
function docsTab(d, sel, ui) {
  if (!sel.list.length && !sel.repo.length) return { body: '<p class="empty">No documents yet.</p>', frame: null };
  const pick = (files, label, on) => `<button class="tab${on ? ' on' : ''}" data-files="${esc(JSON.stringify(files))}">${esc(label)}</button>`;
  const one = (f) => pick([f], bare(f), sel.files.length === 1 && sel.files[0] === f);
  const picker = [...sel.list.map(one), ...sel.compare.map((c) => pick(c.files, c.label, false))].join('');
  const group = sel.repo.length
    ? `\n<details class="repo"${ui.sec?.repo ? ' open' : ''}><summary data-sec="repo">Repository</summary><div class="row wrap">${sel.repo.map(one).join('')}</div>${d.repository?.truncated ? '<p class="empty">Showing the first 200 documents.</p>' : ''}</details>`
    : '';
  const head = `<div class="row wrap">${picker}</div>${group}`;

  const single = sel.files.length === 1 ? sel.files[0] : null;
  const url = single && pageOf(d, single);
  const framed = framedUrl(d, sel.files, ui);
  let bar = '';
  if (url) {
    const to = (view, label) => `<button class="tab${(framed ? 'html' : 'md') === view ? ' on' : ''}" data-view="${view}">${label}</button>`;
    const views = single.endsWith('.html') ? '' : `${to('html', 'HTML')}${to('md', 'Markdown')}`;
    bar = `\n<div class="row wrap"><small>${esc(bare(single))}</small>${views}<a href="${esc(url)}" target="_blank" rel="noopener" data-k="open">Open in new tab</a></div>`;
  }
  if (framed) {
    const frame = frameOf(d, ui, single, framed);
    const changed = frame.stale ? '\n<p class="notice">This file changed. <button data-reload="1">Reload</button></p>' : '';
    const older = frame.older ? '\n<p class="notice">The HTML version is older than the Markdown. Switch to Markdown to read the current text.</p>' : '';
    return { body: `${head}${bar}${changed}${older}`, frame };
  }
  const panes = sel.files.map((f) => {
    const t = ui.texts?.[f];
    const waiting = !t || (t.error === undefined && ui.markdown === undefined);
    const body = waiting ? '<p class="empty">Loading…</p>' : t.error !== undefined ? `<p class="empty">Could not load this file: ${esc(t.error)}</p>` : markup(t.text, ui.markdown);
    return `<article class="doc"><small>${esc(bare(f))}</small>${noteOf(d, f)}${body}</article>`;
  });
  return { body: `${head}${bar}\n<div class="panes">${panes.join('\n')}</div>`, frame: null };
}

/**
 * Notes which documents this render puts on screen (or starts loading), and the version of the pending gate's one
 * when what is shown is known to be that version. A version bound to a page that was behind counts only while its
 * warning is on screen (`ui.warned`, cleared by every render).
 */
function remember(d, ui, sel, frame) {
  for (const f of frame ? [frame.doc] : sel.files) if (ui.shown) ui.shown[htmlOf(f)] = true;
  const gate = gateOf(d);
  if (!gate?.artifact || !ui.seen) return;
  const shown = frame
    ? (frame.gate === gate.name ? frame.version : undefined)
    : sel.files.includes(gate.artifact) && ui.markdown !== undefined && ui.texts?.[gate.artifact]?.text !== undefined ? ui.texts[gate.artifact].version : undefined;
  if (shown !== undefined) (frame?.behind ? ui.warned : ui.seen)[gate.name] = shown;
}

// ---- tabs --------------------------------------------------------------------------------------

function agentsTab(d, b, ui, now) {
  if (ui.agent) {
    // One agent is all the tab shows; "What happened" belongs to the list.
    const got = ui.agentData?.id === ui.agent ? ui.agentData : null;
    const back = '<button data-back="1">← Agents</button>';
    if (!got) return `<p>${back}</p><p class="empty">Loading…</p>`;
    if (got.error !== undefined) return `<p>${back}</p><p class="notice">Could not load this agent: ${esc(got.error)}</p>`;
    const stale = ui.agentError ? `<p class="notice">Could not refresh this agent: ${esc(ui.agentError)}</p>` : '';
    return `${stale}${renderAgentDetail(got.data, ui)}`;
  }
  if (!b.agents?.length) return '<p class="empty">No subagent activity recorded yet.</p>';
  return agentRows({ ...d, board: b }, { columns: ui.columns, now });
}

// ---- one agent ----------------------------------------------------------------------------------

const pre = (text) => `<pre class="plain">${esc(text)}</pre>`;
const section = (title, body) => `<h4>${title}</h4>\n${body}`;
const list = (label, items) => (items?.length ? `<p><b>${label}</b> (${items.length})</p><ul class="files">${items.map((f) => `<li class="mono">${esc(f)}</li>`).join('')}</ul>` : '');

/**
 * What one agent was asked, did and reported (`GET <apiBase>/runs/:id/agents/:agentId`). Every value is escaped; the report is
 * text, never HTML. A reason in `unavailable` is a notice; an unknown cost is never $0.0000.
 */
export function renderAgentDetail(a, ui = {}) {
  const seen = a.model_seen ? `${esc(a.model_seen)}${differs(a.model_seen, a.model_configured) ? ` <span class="mark">differs from configured (${esc(a.model_configured)})</span>` : ''}` : '—';
  const quiet = Math.max(0, Math.floor((nowOf(ui) - (ms(a.started) + (a.ms || 0))) / 60000));
  const state = a.state === 'stale' ? chip(`no signal for ${quiet} min`, 'amber') : chip(a.state, STATE_CLASS[a.state] || 'pend');
  const says = (x, empty) => (x?.text ? `${x.source === 'description' ? '<small>from the Agent call description</small>' : ''}${x.truncated ? '<small>cut at 16,000 characters</small>' : ''}${pre(x.text)}` : `<p class="empty">${empty}</p>`);
  const items = a.did?.items || [];
  const did = items.length ? `<small>showing ${items.length} of ${esc(a.did.total)}</small>${pre(items.map((i) => `${i.tool} ${i.target}`.trim()).join('\n'))}` : '<p class="empty">No tool use recorded.</p>';
  const files = [list('edited', a.files?.edited), list('read', a.files?.read)].join('') || '<p class="empty">No files recorded.</p>';
  const folded = (key, title, body) => `<details${ui.sec?.[key] ? ' open' : ''}><summary data-sec="${key}">${title}</summary>\n${body}</details>`;
  const t = a.tokens;
  const tokens = t ? table(['input', 'output', 'cache read', 'cache write 5m', 'cache write 1h'], [`<tr>${['input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h'].map((k) => `<td>${Number(t[k] || 0).toLocaleString('en-US')}</td>`).join('')}</tr>`]) : '';
  return `<div class="agent"><p><button data-back="1">← Agents</button> <b>${esc(a.agent)}</b> ${state}</p>
<p class="meta">${esc(a.stage ?? '')} · model ${seen} · ${a.ms ? duration(a.ms) : '—'}</p>
${(a.unavailable || []).map((r) => `<p class="notice">Not available: ${esc(r)}</p>`).join('\n')}
${section('Asked', says(a.asked, 'Not available.'))}
${section('Report', says(a.report, 'Not available.'))}
${folded('did', 'Did', did)}
${folded('files', 'Files', files)}
${folded('tokens', 'Tokens', `<p class="est">Cost ${typeof a.usd === 'number' ? money(a.usd) : 'unknown'} · estimate</p>${tokens}`)}</div>`;
}

function gatesTab(d, b) {
  const where = (x) => [x.ts && new Date(x.ts).toLocaleTimeString(), x.stage, d.slices > 1 && x.slice ? `slice ${x.slice}` : null].filter(Boolean).join(' · ');
  const rounds = (b.rounds || []).map((r) => `<div class="row"><b>${d.slices > 1 ? `slice ${esc(r.slice)} · ` : ''}round ${esc(r.round)}</b>${['gate', 'verifier', 'critic'].map((k) => chip(`${k} ${r[k]?.result || 'pending'}`, resultClass(r[k]?.result))).join('')}</div>`);
  const out = [
    ...rounds,
    ...(d.history || []).map((v) => `<div class="finding"><b>${esc(v.stage)}: ${esc(v.data?.verdict)}</b> <small>${esc(where({ ts: v.ts, slice: v.data?.slice }))}</small><p>${esc(v.data?.findings || '')}</p></div>`),
    ...(d.verdicts || []).map((v) => `<div><small>${esc(where(v))}</small><pre class="verdict">${esc(v.line)}</pre></div>`),
    d.revert_check ? `<pre class="verdict">REVERT_CHECK: ${esc(d.revert_check.result)} (${esc(d.revert_check.detail)})</pre>` : '',
    ...(d.gates || []).map((g) => `<p>Approval "${esc(g.name)}": ${esc(g.status)}${g.by ? ` by ${esc(g.by)}` : ''}${g.comment ? ` — ${esc(g.comment)}` : ''}</p>`),
  ].filter(Boolean);
  return out.length ? out.join('\n') : '<p class="empty">No gate results yet.</p>';
}

const tokenTotal = (t) => (typeof t === 'number' ? t : Object.values(t || {}).reduce((s, n) => s + (Number.isFinite(n) ? n : 0), 0));
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

function costTab(d, b) {
  const e = b.economics || {};
  const problems = [d.cost?.error, ...(d.cost?.summary?.problems || [])].filter(Boolean);
  const stages = Object.entries(e.by_stage || {}).map(([k, usd]) => `<tr><td>${esc(k)}</td><td>${money(usd)}</td></tr>`);
  const models = Object.entries(e.by_model || {}).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${money(v?.usd)}</td><td>${compact(tokenTotal(v?.tokens))}</td></tr>`);
  const pct = typeof e.cache_hit_rate === 'number' ? `${Math.round(e.cache_hit_rate * 100)}%` : 'n/a';
  return [
    `<p class="est">Cost estimate · coverage ${esc(e.coverage ?? 'none')}${e.coverage && e.coverage !== 'full' ? ' <span class="mark">partial</span>' : ''}${e.label ? ` · ${esc(e.label)}` : ''}</p>`,
    stages.length ? table(['Stage', 'USD (estimate)'], stages) : '<p class="empty">No cost by stage yet.</p>',
    models.length ? table(['Model', 'USD (estimate)', 'Tokens'], models) : '',
    `<p>Agents working <b>${duration(e.working_ms || 0)}</b> · waiting on a human <b>${duration(e.waiting_ms || 0)}</b> · cache hit rate <b>${pct}</b></p>`,
    problems.length ? `<ul class="problems">${problems.map((p) => `<li class="bad">${esc(p)}</li>`).join('')}</ul>` : '',
  ].filter(Boolean).join('\n');
}

function logTab(d, ui) {
  const logs = (d.artifacts || []).filter((f) => /^logs\/.+\.log$/.test(f));
  const choices = logs.map((f) => `<button class="tab${f === ui.log ? ' on' : ''}" data-log="${esc(f)}">${esc(f.slice(5))}</button>`).join('');
  const shown = ui.log && logs.includes(ui.log) ? (ui.logText?.file === ui.log ? `<pre class="log">${esc(ui.logText.error ?? ui.logText.text)}</pre>` : '<p class="empty">Loading…</p>') : '';
  const items = (d.events || []).slice(-FEED).reverse().map((e) => `<li><time>${esc(e.ts ? new Date(e.ts).toLocaleTimeString() : '')}</time> <b>${esc(e.type)}</b> <span class="mono">${esc([e.stage, e.agent, e.data?.tool, e.data?.command || e.data?.file || e.data?.line || e.data?.reason].filter(Boolean).join(' · '))}</span></li>`);
  return `${containersBlock(ui.containers)}\n${choices ? `<div class="row wrap">${choices}</div>` : ''}${shown}\n<ol class="events">${items.join('\n')}</ol>`;
}

/** The running containers, shown only after the operator opens them (the request runs `docker ps` on the server). */
function containersBlock(box) {
  const open = !!box?.open;
  const head = `<div class="row"><button class="tab${open ? ' on' : ''}" aria-expanded="${open}" data-containers="1">Containers</button>${open ? '<button data-refresh="1">Refresh</button>' : ''}</div>`;
  if (!open) return head;
  if (box.error !== undefined) return `${head}<p class="notice">Could not list containers: ${esc(box.error)}</p>`;
  if (!box.list) return `${head}<p class="empty">Checking containers…</p>`;
  if (!box.list.length) return `${head}<p class="empty">No containers running, or Docker is not reachable.</p>`;
  return `${head}<ul class="files">${box.list.map((c) => `<li class="mono">${esc(`${c.Names} · ${c.Image} · ${c.Status}`)}</li>`).join('')}</ul>`;
}

/** The whole task text when the title is not all of it; folded away when it is long. */
function taskBlock(task, title, open) {
  if (!task || task.trim() === String(title).trim()) return '';
  if (task.split('\n').length <= 3 && task.length <= 240) return `<p class="task">${esc(task)}</p>`;
  return `<details class="task"${open ? ' open' : ''}><summary data-task="1">Show full task</summary><p class="task">${esc(task)}</p></details>`;
}

function pipeline(stages) {
  if (!stages?.length) return '';
  const items = stages.map((s) => `<li class="s-${esc(s.status)}"><b>${esc(s.id)}</b> <span>${s.status === 'gated' ? 'your approval' : esc(s.status)}</span>${s.iterations > 1 ? ` <small>×${esc(s.iterations)}</small>` : ''}</li>`);
  return `<ol class="pipeline" aria-label="Pipeline">${items.join('')}</ol>`;
}

// ---- the drawer --------------------------------------------------------------------------------

/**
 * "What happened", newest first, from what is complete: the stages' own times, the verdicts and the approvals
 * (not `events`, which is cut at 300, except for `guard.blocked`).
 */
function happened(d) {
  const out = [];
  const add = (ts, kind, text) => { if (ts && !Number.isNaN(ms(ts))) out.push({ ts, kind, text }); };
  for (const s of d.stages || []) {
    if (!s.ended) add(s.started, 'running', `${s.id} started`);
    else if (s.status === 'failed') add(s.ended, 'rejected', `${s.id} failed`);
    else if (s.status === 'skipped') add(s.ended, 'skip', `${s.id} skipped`);
    // A gated stage is told by its approval.
    else if (s.status === 'ok') add(s.ended, 'ok', `${s.id} finished`);
  }
  // A slice's round ends with a rejection, whichever stage gave it: the Gates tab's numbering.
  const rejections = {};
  for (const v of d.history || []) {
    const slice = v.data?.slice ?? 1;
    const round = (rejections[slice] || 0) + 1;
    const rejected = v.data?.verdict === 'REJECT';
    if (rejected) rejections[slice] = round;
    const why = rejected ? String(v.data?.findings || '').split('\n')[0].slice(0, 160) : '';
    add(v.ts, rejected ? 'rejected' : 'ok', `${v.stage}: ${rejected ? 'rejected' : 'accepted'} ${d.slices > 1 ? `slice ${slice} ` : ''}round ${round}${why ? `: ${why}` : ''}`);
  }
  for (const g of d.gates || []) {
    add(g.requested, 'need', `${g.name} waiting for approval`);
    if (g.status === 'approved' || g.status === 'rejected') add(g.decided, g.status === 'approved' ? 'ok' : 'rejected', `${g.by || 'you'} ${g.status === 'approved' ? 'approved' : 'asked for changes to'} ${g.name}`);
  }
  for (const e of d.events || []) if (e.type === 'guard.blocked') add(e.ts, 'blocked', `Blocked a tool call: ${e.data?.reason || e.data?.tool || ''}`);
  if (!out.length) return '';
  const items = out.sort((a, b) => ms(b.ts) - ms(a.ts)).map((x) => `<li><time>${esc(new Date(x.ts).toLocaleTimeString())}</time>${glyph(x.kind)}<span>${esc(x.text)}</span></li>`);
  return `<h4>What happened</h4>\n<ol class="feed">${items.join('\n')}</ol>`;
}

const DECIDED = { approve: 'Approved.', reject: 'Changes requested.' };
const requestedAt = (d, gate) => (d.gates || []).find((g) => g.name === gate)?.requested ?? '';

/** The bar at the foot of the panel: what the run needs from the operator, or what was just decided. */
function decideBar(d, card, ui) {
  const n = card?.needs;
  const done = ui.decided;
  if (done && (!n || (n.kind === 'gate' && done.key === `${n.gate}/${requestedAt(d, n.gate)}`))) return `<div class="decide"><p role="status">${done.text}</p></div>`;
  if (!n) return card && needsOf(card) ? `<div class="decide"><p>${ASK}.</p></div>` : '';
  if (n.kind === 'gate') {
    const key = (ui.draftKey || ((run, gate) => `${run}/${gate}`))(d.id, n.gate);
    const at = `data-run="${esc(d.id)}" data-gate="${esc(n.gate)}"${ui.sending ? ' disabled=""' : ''}`;
    return `<div class="decide">${n.artifact ? `<small>${esc(n.artifact)}</small>` : ''}
<textarea rows="2" data-key="${esc(key)}" aria-label="Comment" placeholder="Comment (required to request changes)">${esc((ui.drafts || {})[key] || '')}</textarea>
${ui.refusal ? `<p class="err" role="alert">${esc(ui.refusal)}</p>` : ''}<div class="row"><button class="pri" data-act="approve" ${at}>Approve ${esc(n.gate)}</button><button data-act="reject" ${at}>Request changes</button></div></div>`;
  }
  if (n.kind === 'pr') {
    const link = https(n.url);
    if (link) return `<div class="decide"><div class="row"><a class="btn pri" data-k="gh" href="${esc(link)}" target="_blank" rel="noreferrer">Review on GitHub</a></div></div>`;
    const text = n.command || n.url || '';
    const copy = text ? `<code>${esc(text)}</code> <button data-copy="${esc(text)}">${ui.copied === true ? 'Copied' : 'Copy'}</button>` : 'No pull request link was recorded.';
    const failed = ui.copied === 'failed' ? '<p class="err" role="alert">Could not copy. Select the command and copy it.</p>' : '';
    return `<div class="decide"><div class="row">${n.url && n.command ? `<code>${esc(n.url)}</code> ` : ''}${copy}</div>${failed}</div>`;
  }
  return `<div class="decide"><p class="bad">${esc(n.reason || 'Stopped')}</p><p>To continue this run, use <code>/factory:resume</code> in Claude Code.</p></div>`;
}

/**
 * The drawer for one run (`GET <apiBase>/runs/:id`, with its `board` key). `ui` is the drawer's state (`newUi`);
 * rendering applies the document choice to it so the next render keeps it.
 */
export function renderDrawer(d, ui = {}) {
  const { pre, frame, post } = drawerParts(d, ui);
  return `${pre}${frame ? `\n${frameHtml(frame)}` : ''}${post}`;
}

/** The drawer around the frame: what stands above it, the page to frame (or null) and what stands below. */
function drawerParts(d, ui) {
  const b = d.board || {};
  const card = b.card || {};
  const sel = pickDocs(d, ui);
  if (ui.tab === 'documents') chooseViews(d, sel, ui); // before `ui.files` moves on: it says what was on screen
  Object.assign(ui, { files: sel.files, gateSeen: sel.gateSeen });
  const tab = TABS.some(([k]) => k === ui.tab) ? ui.tab : 'agents';
  const now = nowOf(ui);
  const docs = tab === 'documents' ? docsTab(d, sel, ui) : null;
  if (!docs?.frame) ui.frame = null;
  if (!docs) ui.auto = {}; // coming back to the tab decides the views again
  ui.warned = {};
  if (docs) remember(d, ui, sel, docs.frame);
  const body = docs ? docs.body : { agents: () => agentsTab(d, b, ui, now) +(ui.agent ? '' : happened(d)), gates: () => gatesTab(d, b), cost: () => costTab(d, b), log: () => logTab(d, ui) }[tab]();
  const arch = typeof d.arch_needed === 'boolean' ? `${d.arch_needed ? '' : 'no '}design discussion needed` : null;
  const facts = [d.slices > 1 ? `slice ${d.slice}/${d.slices}` : null, card.round > 1 ? `round ${card.round}` : null, d.unattended ? 'unattended' : null, arch].filter(Boolean).join(' · ');
  const title = card.title || d.task;
  const [kind, name] = cardState(card);
  const stopped = card.state === 'blocked' || card.state === 'failed';
  // A finished run has a reason too ("merged"), which is no failure.
  const reason = stopped ? d.reason || card.needs?.reason : null;
  const sum = reason ? `<p class="d-sum bad">${esc(reason)}</p>` : card.status_line?.text ? `<p class="d-sum">${esc(card.status_line.text)}</p>` : '';
  // Beside the Inbox list the panel is part of the page: it has nothing to close or widen.
  const controls = ui.inline ? '' : `<button class="expand" data-expand="1" aria-pressed="${!!ui.wide}">Expand</button><button class="close" data-close="1" aria-label="Close">×</button>`;
  const pre = `<div class="d-top">${card.state ? glyph(kind, name) : ''}${card.issue ? `<span>#${esc(card.issue)}</span>` : ''}<code class="branch" title="${esc(d.id)}">${esc(d.branch || d.id)}</code><span class="r"></span>${controls}</div>
<div class="d-head"><b class="title">${esc(title)}</b></div>
${sum}${taskBlock(d.task, title, ui.fullTask)}${facts ? `<p class="meta">${esc(facts)}</p>` : ''}${pipeline(d.stages)}
${ui.failed || ui.note ? `<p class="banner" role="alert">${esc(ui.failed || ui.note)}</p>` : ''}
<nav class="row tabs" role="tablist">${TABS.map(([k, label]) => `<button class="tab${k === tab ? ' on' : ''}" role="tab" aria-selected="${k === tab}" data-tab="${k}">${label}</button>`).join('')}</nav>
<div class="d-body" role="tabpanel">${body}</div>`;
  return { pre, frame: docs?.frame ?? null, post: decideBar(d, card, ui) };
}

const CONTROLS = 'button,a,summary,textarea';
// A change in any of these means the open agent has something new to say.
const WATCHED = ['state', 'last_seen', 'ended', 'ms', 'status', 'usd', 'model_seen'];
/** Which control this is, whatever a redraw did to the element: its data attributes say it. */
const identity = (node) => JSON.stringify(Object.entries(node?.dataset || {}).sort());

// ---- the controller ------------------------------------------------------------------------------

/**
 * Keeps one drawer on `el`. `api(path)` is the token-carrying request function; `hold()` is true while the operator is
 * typing in the drawer (a passive repaint then waits). `open(id)` shows the run once `show(detail)` delivers it;
 * clicks arrive as `click(dataset)`, and `fail(id, message)` reports that the run could not be loaded.
 * After `stop()` it requests and writes nothing, and answers still in flight are dropped.
 */
export function createDrawer({ apiBase, api, el, drafts = {}, keyOf, now, hold = () => false, onClose = () => {}, loadMarkdown: load = loadMarkdown, copy = (text) => navigator.clipboard.writeText(text) }) {
  let [stopped, run, detail, gen, columns, markdown] = [false, null, null, 0, [], undefined];
  let [ui, asking] = [newUi(), null];
  // A passive repaint was skipped because a comment was being typed.
  let owed = false;
  const fresh = () => newUi({ drafts, draftKey: keyOf, columns, now, markdown });
  // The elements around a shown page. A frame that leaves the document loads again, so they are updated in place.
  let mounted = null;

  function show(parts) {
    const doc = el.ownerDocument;
    if (!parts.frame || !doc?.createElement) {
      mounted = null;
      el.innerHTML = `${parts.pre}${parts.frame ? frameHtml(parts.frame) : ''}${parts.post}`;
      return;
    }
    if (mounted?.state !== parts.frame) {
      const [pre, box, post, label, frame] = ['div', 'div', 'div', 'small', 'iframe'].map((tag) => doc.createElement(tag));
      [pre.className, box.className, post.className] = ['part', 'framebox', 'part'];
      const name = fileName(parts.frame.doc);
      label.innerHTML = esc(name);
      // The seal goes on before the address, so the page never loads without it.
      frame.setAttribute('sandbox', SANDBOX);
      frame.setAttribute('title', name);
      frame.setAttribute('src', parts.frame.src);
      box.append(label, frame);
      el.replaceChildren(pre, box, post);
      mounted = { state: parts.frame, pre, post, frame };
    }
    mounted.pre.innerHTML = parts.pre;
    mounted.post.innerHTML = parts.post;
  }

  function paint(active = false) {
    if (stopped || !run) return;
    if (!active && hold()) { owed = true; return; }
    owed = false;
    if (!active) ui.scroll = el.scrollTop;
    const held = el.ownerDocument?.activeElement;
    // Focus inside the page stays there: the frame is not redrawn.
    const had = held && held !== el && held !== mounted?.frame && el.contains?.(held) ? identity(held) : null;
    const caret = had && typeof held.selectionStart === 'number' ? [held.selectionStart, held.selectionEnd] : null;
    el.className = ui.inline ? 'drawer inline' : ui.wide ? 'drawer wide' : 'drawer';
    // Without a run yet there is still a way to close the panel.
    if (detail) show(drawerParts(detail, ui));
    else {
      mounted = null;
      el.innerHTML = `<div class="d-head"><b class="title">Run</b>${ui.inline ? '' : '<button class="close" data-close="1" aria-label="Close">×</button>'}</div>${ui.failed || ui.note ? `<p class="banner" role="alert">${esc(ui.failed || ui.note)}</p>` : '<p class="empty">Loading…</p>'}`;
    }
    el.scrollTop = ui.scroll;
    if (had) {
      // The same control gets the focus back; one that is gone leaves it in the panel.
      const same = [...(el.querySelectorAll?.(CONTROLS) || [])].find((n) => identity(n) === had);
      if (same) same.focus({ preventScroll: true }); else el.focus?.({ preventScroll: true });
      if (same && caret) same.setSelectionRange?.(...caret);
    }
  }

  /** Fetches the shown documents or log again, and repaints only when their text changed. */
  async function sync() {
    const mine = gen;
    let changed = false;
    const same = (a, b) => a?.text === b.text && a?.error === b.error && a?.file === b.file && a?.version === b.version;
    // A page in the frame needs no text, and a page without Markdown has none.
    const wanted = !detail || framedUrl(detail, ui.files, ui) ? [] : ui.files.filter((f) => !f.endsWith('.html'));
    if (ui.tab === 'documents' && wanted.length) {
      // Taken before the request, so the text is never older than the version kept with it.
      const gate = gateOf(detail);
      const version = gate && detail.versions?.[gate.name];
      asking ??= (async () => { try { markdown = (await load()) || null; } catch { markdown = null; } })();
      const [got] = await Promise.all([loadTexts(api, apiBase, run, wanted), markdown === undefined ? asking : null]);
      if (stopped || mine !== gen) return;
      if (ui.markdown !== markdown) [ui.markdown, changed] = [markdown, true];
      for (const [f, v] of Object.entries(got)) {
        if (version !== undefined && f === gate.artifact && v.text !== undefined) v.version = version;
        if (!same(ui.texts[f], v)) [ui.texts[f], changed] = [v, true];
      }
    }
    if (ui.tab === 'log' && ui.log) {
      const file = ui.log;
      let v;
      try { v = { file, text: String(await api(`${apiBase}/runs/${encodeURIComponent(run)}/artifact?tail=200&path=${encodeURIComponent(file)}`)) }; } catch (e) { v = { file, error: e.message }; }
      if (stopped || mine !== gen) return;
      if (!same(ui.logText, v)) [ui.logText, changed] = [v, true];
    }
    if (changed) paint();
  }

  /** The open agent's row in the run, as far as a change in it matters; null without one. */
  const rowOf = (id) => {
    const a = detail?.board?.agents?.find((x) => x.agent_id === id);
    return a ? JSON.stringify(WATCHED.map((k) => a[k] ?? null)) : null;
  };

  /**
   * Asks for one agent's detail; the answer is dropped when the drawer moved on, closed or stopped. A failed
   * refresh keeps what is shown. Changes while the request is out give one more afterwards.
   */
  async function fetchAgent(id) {
    const [mine, id0] = [gen, run];
    const request = { again: false };
    ui.request = request;
    let v;
    try { v = { id, data: await api(`${apiBase}/runs/${encodeURIComponent(id0)}/agents/${encodeURIComponent(id)}`) }; } catch (e) { v = { id, error: e.message }; }
    if (stopped || mine !== gen || ui.agent !== id || ui.request !== request) return;
    ui.request = null;
    const first = !ui.agentData;
    if (v.error !== undefined && ui.agentData?.data) ui.agentError = v.error;
    else [ui.agentData, ui.agentError] = [v, ''];
    paint(first);
    if (request.again) fetchAgent(id);
  }

  function openAgent(id) {
    [ui.agent, ui.agentData, ui.agentError, ui.sec, ui.row] = [id, null, '', {}, rowOf(id)];
    paint(true);
    fetchAgent(id);
  }

  function refreshAgent() {
    if (!ui.agent) return;
    const row = rowOf(ui.agent);
    if (row === null || row === ui.row) return;
    const known = ui.row !== null;
    ui.row = row;
    // Without an earlier row the request that opened the agent already has this.
    if (!known) return;
    if (ui.request) ui.request.again = true;
    else fetchAgent(ui.agent);
  }

  /** Asks for the running containers, one request at a time; a failure replaces the list with its message. */
  async function listContainers() {
    const [mine, box] = [gen, ui.containers];
    if (box.busy) return;
    box.busy = true;
    let out;
    try { const list = await api(`${apiBase}/sandbox`); out = { list: Array.isArray(list) ? list : [], error: undefined }; } catch (e) { out = { list: undefined, error: e.message }; }
    if (stopped || mine !== gen) return;
    Object.assign(box, out, { busy: false });
    paint();
  }

  const close = () => { gen++; [run, detail] = [null, null]; el.hidden = true; el.innerHTML = ''; };
  /** The version to send: that of a warned page on screen, else the last one whose text was shown. */
  const versionOf = (id, gate) => (id === run ? ui.warned[gate] ?? ui.seen[gate] : undefined);
  return {
    setColumns(c) { columns = c || []; ui.columns = columns; },
    /** `tab: 'auto'` picks the tab that helps decide, once the run is known. An inline panel takes no focus. */
    open(id, { inline = false, tab = 'agents' } = {}) {
      if (stopped || id === run) return;
      gen++;
      [run, detail, ui] = [id, null, fresh()];
      Object.assign(ui, { inline, tab });
      el.hidden = false;
      paint(true);
      if (!inline) el.focus?.();
    },
    show(d) {
      if (stopped || !run || d?.id !== run) return;
      [detail, ui.failed] = [d, ''];
      if (ui.tab === 'auto') {
        const kind = d.board?.card?.needs?.kind;
        ui.tab = kind === 'gate' ? 'documents' : kind ? 'gates' : 'agents';
      }
      paint();
      refreshAgent();
      sync();
    },
    /** Shows one agent of the open run. */
    openAgent(id) {
      if (stopped || !run) return;
      ui.tab = 'agents';
      openAgent(String(id));
    },
    /** The version of the gate's document that was last on screen, to send with a decision; undefined if never shown. */
    version: versionOf,
    /**
     * True when the gate's document has been on screen, but never as the version there is to approve: opened before the
     * gate, or still loading. A decision would then carry no version, so it must not be sent.
     */
    unread(id, gate) {
      const artifact = detail?.gates?.find((g) => g.name === gate && g.status === 'pending')?.artifact;
      return id === run && !!artifact && detail.versions?.[gate] !== undefined && !!ui.shown[htmlOf(artifact)] && versionOf(id, gate) === undefined;
    },
    /** The comment box lost the focus: make up a repaint it held back. */
    resume() { if (owed) paint(); },
    setInline(inline) {
      if (stopped || !run) return;
      ui.inline = inline;
      paint(true);
    },
    /** False while a decision on this run is on its way, so a second press sends nothing. */
    sending(id) {
      if (stopped || id !== run || ui.sending) return false;
      [ui.sending, ui.refusal] = [true, ''];
      return true;
    },
    decided(id, gate, decision, resumed) {
      if (stopped || id !== run || !detail) return;
      const then = resumed ? 'The run is continuing.' : 'Continue in your Claude Code session.';
      [ui.sending, ui.decided] = [false, { key: `${gate}/${requestedAt(detail, gate)}`, text: `${DECIDED[decision]} ${then}` }];
      paint(true);
    },
    refused(id, message) {
      if (stopped || id !== run) return;
      [ui.sending, ui.refusal] = [false, message];
      paint(true);
      const box = el.querySelectorAll?.('textarea')?.[0];
      box?.focus();
      box?.setSelectionRange?.(box.value.length, box.value.length);
    },
    note(message) {
      if (stopped || !run || ui.note === message) return;
      ui.note = message;
      paint();
    },
    fail(id, message) {
      if (stopped || id !== run) return;
      ui.failed = `Could not load this run: ${message}`;
      paint();
    },
    click(data) {
      if (stopped || !run) return;
      if (data.close !== undefined) { close(); onClose(); return; }
      if (data.agent !== undefined) { openAgent(String(data.agent)); return; }
      // The summary element opens itself; only the choice is remembered for the next redraw.
      if (data.task !== undefined) { ui.fullTask = !ui.fullTask; return; }
      if (data.sec !== undefined) { ui.sec[data.sec] = !ui.sec[data.sec]; return; }
      if (data.expand !== undefined) { ui.wide = !ui.wide; ui.scroll = el.scrollTop; paint(true); return; }
      if (data.copy !== undefined) {
        const mine = gen;
        // Without clipboard access the command stays on screen to select.
        const told = (copied) => { if (!stopped && mine === gen) { ui.copied = copied; paint(); } };
        Promise.resolve().then(() => copy(data.copy)).then(() => told(true), () => told('failed'));
        return;
      }
      if (data.containers !== undefined) {
        const box = (ui.containers ??= { open: false });
        box.open = !box.open;
        ui.scroll = el.scrollTop;
        paint(true);
        if (box.open) listContainers();
        return;
      }
      if (data.refresh !== undefined) { if (ui.containers?.open) listContainers(); return; }
      if (data.back !== undefined) { [ui.agent, ui.agentData] = [null, null]; paint(true); return; }
      if (data.reload !== undefined) { [ui.frame, ui.auto] = [null, {}]; ui.scroll = el.scrollTop; paint(true); sync(); return; }
      try {
        if (TABS.some(([k]) => k === data.tab)) ui.tab = data.tab;
        else if (data.view && ui.files.length === 1) ui.view[ui.files[0]] = data.view;
        else if (data.files) [ui.files, ui.auto] = [JSON.parse(data.files).filter((f) => typeof f === 'string'), {}];
        else if (data.log) [ui.log, ui.logText] = [data.log, null];
        else return;
      } catch { return; }
      ui.scroll = 0;
      paint(true);
      sync();
    },
    close() { if (!stopped && run) { close(); onClose(); } },
    stop() { stopped = true; close(); },
  };
}
