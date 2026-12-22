// The run drawer: Agents, Documents, Gates, Cost and Log for one run. Plain browser JavaScript, no dependencies.
// The `render*` functions return HTML strings and escape everything they insert; `createDrawer` is the only part
// that touches an element, and only the one it is given. Every request is built from `apiBase`.
// markdown.js is only needed for the Documents tab, so it is never imported statically (a failed static import
// would stop the whole board): `loadMarkdown` fetches it on demand.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);
const ms = (t) => Date.parse(t);
const TABS = [['agents', 'Agents'], ['documents', 'Documents'], ['gates', 'Gates'], ['cost', 'Cost'], ['log', 'Log']];
const FEED = 150;
const STATE_CLASS = { running: 'run', done: 'pass', stale: 'amber' };
const COMPARE = [['arch/approach-', 'compare approaches'], ['arch/critique-', 'compare critiques']];

/** 38m 12s, 1h 04m, 9s. */
export function duration(n) {
  const s = Math.max(0, Math.floor(n / 1000));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return m ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
}

// A null usd is unknown (no transcripts, or an unpriced model); only a real 0 is $0.0000.
const money = (n) => (typeof n === 'number' && Number.isFinite(n) ? `$${n.toFixed(4)}` : 'unknown');
const chip = (text, cls = '') => `<span class="chip${cls ? ` ${cls}` : ''}">${esc(text)}</span>`;
const resultClass = (r) => (r === 'PASS' ? 'pass' : r === 'REJECT' ? 'rej' : 'pend');
const nowOf = (ui) => (typeof ui.now === 'function' ? ui.now() : ui.now ?? Date.now());
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>\n${rows.join('\n')}</tbody></table></div>`;

/** The drawer's own state: what the operator chose, kept across re-renders. */
export const newUi = (over = {}) => ({ tab: 'agents', files: [], gateSeen: null, log: null, logText: null, texts: {}, scroll: 0, note: '', failed: '', drafts: {}, columns: [], agent: null, agentData: null, fullTask: false, containers: null, ...over });

// ---- documents ---------------------------------------------------------------------------------

/**
 * Which documents to show: a newly pending gate's artifact is chosen once per
 * run/gate/requested key; otherwise the selection stays while its file exists; the default is ARCHITECTURE.md,
 * else the first .md. `compare` lists the groups that get a compare button.
 */
export function pickDocs(d, ui = {}) {
  const list = (d.artifacts || []).filter((f) => f.endsWith('.md'));
  let [files, gateSeen] = [ui.files || [], ui.gateSeen ?? null];
  const waiting = d.status === 'awaiting_human' && (d.gates || []).find((g) => g.status === 'pending');
  const key = waiting && `${d.id}/${waiting.name}/${waiting.requested}`;
  if (key && key !== gateSeen && list.includes(waiting.artifact)) [files, gateSeen] = [[waiting.artifact], key];
  if (!files.some((f) => list.includes(f))) files = list.length ? [list.find((f) => f === 'arch/ARCHITECTURE.md') || list[0]] : [];
  const compare = COMPARE.map(([prefix, label]) => ({ label, files: list.filter((f) => f.startsWith(prefix)) })).filter((c) => c.files.length > 1);
  return { list, files, gateSeen, compare };
}

/** Fetches documents from `<apiBase>/runs/:id/artifact`. Never throws: a file that cannot be read is `{ error }`. */
export async function loadTexts(api, apiBase, id, files) {
  const out = {};
  await Promise.all(files.map(async (f) => {
    try {
      out[f] = { text: String(await api(`${apiBase}/runs/${encodeURIComponent(id)}/artifact?path=${encodeURIComponent(f)}`)) };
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

function docsTab(sel, ui) {
  if (!sel.list.length) return '<p class="empty">No documents yet.</p>';
  const pick = (files, label, on) => `<button class="tab${on ? ' on' : ''}" data-files="${esc(JSON.stringify(files))}">${esc(label)}</button>`;
  const picker = [
    ...sel.list.map((f) => pick([f], f, sel.files.length === 1 && sel.files[0] === f)),
    ...sel.compare.map((c) => pick(c.files, c.label, false)),
  ].join('');
  const panes = sel.files.map((f) => {
    const t = ui.texts?.[f];
    const waiting = !t || (t.error === undefined && ui.markdown === undefined);
    const body = waiting ? '<p class="empty">Loading…</p>' : t.error !== undefined ? `<p class="empty">Could not load this file: ${esc(t.error)}</p>` : markup(t.text, ui.markdown);
    return `<article class="doc"><small>${esc(f)}</small>${body}</article>`;
  });
  return `<div class="row wrap">${picker}</div>\n<div class="panes">${panes.join('\n')}</div>`;
}

// ---- tabs --------------------------------------------------------------------------------------

/** The model configured for the agent's stage: its column's, else the card's column's. */
function configuredModel(a, card, ui) {
  const cols = ui.columns || [];
  return (cols.find((c) => (c.stages || []).includes(a.stage)) || cols.find((c) => c.id === card?.column))?.model ?? null;
}

const differs = (seen, configured) => !!(seen && configured && !String(seen).toLowerCase().includes(String(configured).toLowerCase()));

function stateChip(a, now) {
  if (a.state === 'stale') return chip(`no signal for ${Math.max(0, Math.floor((now - ms(a.last_seen)) / 60000))} min`, 'amber');
  return chip(a.state, STATE_CLASS[a.state] || 'pend');
}

function agentsTab(b, ui, now) {
  if (ui.agent) {
    const got = ui.agentData?.id === ui.agent ? ui.agentData : null;
    const back = '<button data-back="1">← Agents</button>';
    if (!got) return `<p>${back}</p><p class="empty">Loading…</p>`;
    return got.error !== undefined ? `<p>${back}</p><p class="notice">Could not load this agent: ${esc(got.error)}</p>` : renderAgentDetail(got.data, ui);
  }
  if (!b.agents?.length) return '<p class="empty">No subagent activity recorded yet.</p>';
  const rows = b.agents.map((a) => {
    const conf = configuredModel(a, b.card, ui);
    const seen = a.model_seen ? `${esc(a.model_seen)}${differs(a.model_seen, conf) ? ` <span class="mark">differs from configured (${esc(conf)})</span>` : ''}` : '—';
    return `<tr data-agent="${esc(a.agent_id)}"><td>${esc(a.role || a.agent)}<br><small>${esc(a.stage ?? '')}</small></td><td>${seen}</td><td>${stateChip(a, now)}</td><td>${esc(a.status ?? '')}</td><td>${a.ms ? duration(a.ms) : '—'}</td><td>${money(a.usd)}</td></tr>`;
  });
  return `${table(['Agent', 'Model seen', 'State', 'Status', 'Time', 'USD (estimate)'], rows)}`;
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
  const t = a.tokens;
  const tokens = t ? table(['input', 'output', 'cache read', 'cache write 5m', 'cache write 1h'], [`<tr>${['input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h'].map((k) => `<td>${Number(t[k] || 0).toLocaleString('en-US')}</td>`).join('')}</tr>`]) : '';
  return `<div class="agent"><p><button data-back="1">← Agents</button> <b>${esc(a.agent)}</b> ${state}</p>
<p class="meta">${esc(a.stage ?? '')} · model ${seen} · ${a.ms ? duration(a.ms) : '—'}</p>
${(a.unavailable || []).map((r) => `<p class="notice">Not available: ${esc(r)}</p>`).join('\n')}
${section('Asked', says(a.asked, 'Not available.'))}
${section('Did', did)}
${section('Files', files)}
${section('Report', says(a.report, 'Not available.'))}
${section('Tokens', `<p class="est">Cost ${typeof a.usd === 'number' ? money(a.usd) : 'unknown'} · estimate</p>${tokens}`)}</div>`;
}

function gatesTab(d, b) {
  const where = (x) => [x.ts && new Date(x.ts).toLocaleTimeString(), x.stage, d.slices > 1 && x.slice ? `slice ${x.slice}` : null].filter(Boolean).join(' · ');
  const rounds = (b.rounds || []).map((r) => `<div class="row"><b>${d.slices > 1 ? `slice ${esc(r.slice)} · ` : ''}round ${esc(r.round)}</b>${['gate', 'verifier', 'critic'].map((k) => chip(`${k} ${r[k]?.result || 'pending'}`, resultClass(r[k]?.result))).join('')}</div>`);
  const out = [
    ...rounds,
    ...(d.verdicts || []).map((v) => `<div><small>${esc(where(v))}</small><pre class="verdict">${esc(v.line)}</pre></div>`),
    ...(d.history || []).map((v) => `<div class="card"><b>${esc(v.stage)}: ${esc(v.data?.verdict)}</b> <small>${esc(where({ ts: v.ts, slice: v.data?.slice }))}</small><p>${esc(v.data?.findings || '')}</p></div>`),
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

/** What the run waits for, with the same controls as the Needs-you strip (they share its comment draft). */
function needsBlock(d, card, ui) {
  const n = card?.needs;
  if (!n) return '';
  if (n.kind === 'gate') {
    const key = (ui.draftKey || ((run, gate) => `${run}/${gate}`))(d.id, n.gate);
    const at = `data-run="${esc(d.id)}" data-gate="${esc(n.gate)}"`;
    return `<div class="need"><span class="what">approve ${esc(n.gate)}</span>${n.artifact ? ` <span class="from">${esc(n.artifact)}</span>` : ''}
<textarea rows="2" data-key="${esc(key)}" aria-label="Comment" placeholder="Comment (required to request changes)">${esc((ui.drafts || {})[key] || '')}</textarea>
<div class="row"><button class="pri" data-act="approve" ${at}>Approve</button><button data-act="reject" ${at}>Request changes</button></div></div>`;
  }
  if (n.kind === 'pr') {
    const link = https(n.url);
    return `<div class="need"><span class="what">review PR</span> ${link ? `<a href="${esc(link)}" target="_blank" rel="noreferrer">Open on GitHub</a>` : ''}${[link ? null : n.url, n.command].filter(Boolean).map((t) => ` <code>${esc(t)}</code>`).join('')}</div>`;
  }
  return `<div class="need"><span class="what bad">${esc(card.state)}</span> ${esc(n.reason || '')}</div>`;
}

/**
 * The drawer for one run (`GET <apiBase>/runs/:id`, with its `board` key). `ui` is the drawer's state (`newUi`);
 * rendering applies the document choice to it so the next render keeps it.
 */
export function renderDrawer(d, ui = {}) {
  const b = d.board || {};
  const card = b.card || {};
  const sel = pickDocs(d, ui);
  Object.assign(ui, { files: sel.files, gateSeen: sel.gateSeen });
  const tab = TABS.some(([k]) => k === ui.tab) ? ui.tab : 'agents';
  const now = nowOf(ui);
  const body = { agents: () => agentsTab(b, ui, now), documents: () => docsTab(sel, ui), gates: () => gatesTab(d, b), cost: () => costTab(d, b), log: () => logTab(d, ui) }[tab]();
  const arch = typeof d.arch_needed === 'boolean' ? `${d.arch_needed ? '' : 'no '}design discussion needed` : null;
  const facts = [d.id, d.branch, card.stage, d.slices > 1 ? `slice ${d.slice}/${d.slices}` : null, d.unattended ? 'unattended' : null, arch].filter(Boolean).join(' · ');
  const title = card.title || d.task;
  return `<div class="d-head"><b class="title">${card.issue ? `#${esc(card.issue)} ` : ''}${esc(title)}</b>${chip(d.status)}<button class="close" data-close="1" aria-label="Close">×</button></div>
${taskBlock(d.task, title, ui.fullTask)}<p class="meta">${esc(facts)}</p>${pipeline(d.stages)}
${ui.failed || ui.note ? `<p class="banner" role="alert">${esc(ui.failed || ui.note)}</p>` : ''}${d.reason ? `<p class="banner">${esc(d.reason)}</p>` : ''}${needsBlock(d, card, ui)}
<nav class="row tabs" role="tablist">${TABS.map(([k, label]) => `<button class="tab${k === tab ? ' on' : ''}" role="tab" aria-selected="${k === tab}" data-tab="${k}">${label}</button>`).join('')}</nav>
<div class="d-body" role="tabpanel">${body}</div>`;
}

// ---- the controller ------------------------------------------------------------------------------

/**
 * Keeps one drawer on `el`. `api(path)` is the token-carrying request function; `hold()` is true while the operator is
 * typing in the drawer (a passive repaint then waits). `open(id)` shows the run once `show(detail)` delivers it;
 * clicks arrive as `click(dataset)`, and `fail(id, message)` reports that the run could not be loaded.
 * After `stop()` it requests and writes nothing, and answers still in flight are dropped.
 */
export function createDrawer({ apiBase, api, el, drafts = {}, keyOf, now, hold = () => false, onClose = () => {}, loadMarkdown: load = loadMarkdown }) {
  let [stopped, run, detail, gen, columns, markdown] = [false, null, null, 0, [], undefined];
  let [ui, asking] = [newUi(), null];
  const fresh = () => newUi({ drafts, draftKey: keyOf, columns, now, markdown });

  function paint(active = false) {
    if (stopped || !run || (!active && hold())) return;
    if (!active) ui.scroll = el.scrollTop;
    // Without a run yet there is still a way to close the panel.
    el.innerHTML = detail ? renderDrawer(detail, ui)
      : `<div class="d-head"><b class="title">Run</b><button class="close" data-close="1" aria-label="Close">×</button></div>${ui.failed || ui.note ? `<p class="banner" role="alert">${esc(ui.failed || ui.note)}</p>` : '<p class="empty">Loading…</p>'}`;
    for (const r of el.querySelectorAll?.('tr[data-agent]') || []) r.tabIndex = 0; // agent rows are reachable by keyboard
    el.scrollTop = ui.scroll;
  }

  /** Fetches the shown documents or log again, and repaints only when their text changed. */
  async function sync() {
    const mine = gen;
    let changed = false;
    const same = (a, b) => a?.text === b.text && a?.error === b.error && a?.file === b.file;
    if (ui.tab === 'documents' && ui.files.length) {
      asking ??= (async () => { try { markdown = (await load()) || null; } catch { markdown = null; } })();
      const [got] = await Promise.all([loadTexts(api, apiBase, run, ui.files), markdown === undefined ? asking : null]);
      if (stopped || mine !== gen) return;
      if (ui.markdown !== markdown) [ui.markdown, changed] = [markdown, true];
      for (const [f, v] of Object.entries(got)) if (!same(ui.texts[f], v)) [ui.texts[f], changed] = [v, true];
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

  /** Asks for one agent's detail; the answer is dropped when the drawer moved on, closed or stopped. */
  async function openAgent(id) {
    const [mine, id0] = [gen, run];
    [ui.agent, ui.agentData] = [id, null];
    paint(true);
    let v;
    try { v = { id, data: await api(`${apiBase}/runs/${encodeURIComponent(id0)}/agents/${encodeURIComponent(id)}`) }; } catch (e) { v = { id, error: e.message }; }
    if (stopped || mine !== gen || ui.agent !== id) return;
    ui.agentData = v;
    paint(true);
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
  return {
    setColumns(c) { columns = c || []; ui.columns = columns; },
    open(id) {
      if (stopped || id === run) return;
      gen++;
      [run, detail, ui] = [id, null, fresh()];
      el.hidden = false;
      paint(true);
      el.focus?.();
    },
    show(d) {
      if (stopped || !run || d?.id !== run) return;
      [detail, ui.failed] = [d, ''];
      paint();
      sync();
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
      try {
        if (TABS.some(([k]) => k === data.tab)) ui.tab = data.tab;
        else if (data.files) ui.files = JSON.parse(data.files).filter((f) => typeof f === 'string');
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
