// The Economics view: the ledger as an estimate, one run's cost by stage and model, working versus waiting time and the
// cache hit rate. Plain browser JavaScript, no dependencies. `renderEconomics` returns an HTML string and escapes everything
// it inserts; `createEconomics` is the only part that touches an element, and every request is built from `apiBase`.
// An unknown cost (usd null) is "n/a", never $0.0000; the server's own label says it is an estimate.

import { duration } from './drawer.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const usd = (n) => (typeof n === 'number' && Number.isFinite(n) ? `$${n.toFixed(4)}` : 'n/a');
const pct = (r) => (typeof r === 'number' && Number.isFinite(r) ? `${Math.round(r * 100)}%` : 'n/a');
const sum = (t) => (typeof t === 'number' ? t : Object.values(t || {}).reduce((s, n) => s + (Number.isFinite(n) ? n : 0), 0));
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const table = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>\n${rows.join('\n')}</tbody></table></div>`;

/** The ledger rows, with a leading Project column when the rows come from several projects. */
function ledgerTable(data, pick) {
  const central = data.runs.some((r) => r.project_name !== undefined);
  const rows = data.runs.map((r) => {
    const mark = r.coverage !== 'full' && typeof r.usd === 'number' ? ' <span class="mark">partial</span>' : '';
    const on = pick.run === r.run && (pick.project ?? null) === (r.project ?? null);
    return `<tr class="pick${on ? ' sel' : ''}" tabindex="0" data-run="${esc(r.run)}"${central ? ` data-project="${esc(r.project)}"` : ''}>${central ? `<td>${esc(r.project_name)}</td>` : ''}<td>${esc(r.run)}</td><td>${esc(r.task)}</td><td>${esc(r.status)}</td><td>${esc(String(r.created ?? '').slice(0, 16).replace('T', ' '))}</td><td>${esc(r.coverage)}</td><td>${esc(r.messages)}</td><td>${usd(r.usd)}${mark}</td></tr>`;
  });
  return table([...(central ? ['Project'] : []), 'Run', 'Task', 'Status', 'Created', 'Coverage', 'Messages', 'USD (estimate)'], rows);
}

/** One run's cost split, from `board.economics` of `GET /api/runs/:id`. */
function runBlock(run, pick) {
  const stages = Object.entries(run.by_stage || {}).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${usd(v)}</td></tr>`);
  const models = Object.entries(run.by_model || {}).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${usd(v?.usd)}</td><td>${compact(sum(v?.tokens))}</td></tr>`);
  return `<h3>This run${pick.run ? ` · ${esc(pick.run)}` : ''}</h3>
<p class="est">${run.label ? esc(run.label) : 'Estimate'} · coverage ${esc(run.coverage ?? 'none')}</p>
${stages.length ? table(['Stage', 'USD (estimate)'], stages) : '<p class="empty">No cost by stage yet.</p>'}
${models.length ? table(['Model', 'USD (estimate)', 'Tokens'], models) : ''}
<p>Agents working <b>${duration(run.working_ms || 0)}</b> · waiting on a human <b>${duration(run.waiting_ms || 0)}</b> (PR review time is not counted) · cache hit rate <b>${pct(run.cache_hit_rate)}</b></p>`;
}

/**
 * `data` is `GET <apiBase>/economics` or, for the All-projects view, `GET <apiBase>/projects/economics` (or `{ error }`).
 * `run` is the selected run's `board.economics` (or null); `pick` is `{ run, project, error }`, the row that was chosen.
 */
export function renderEconomics(data, run = null, pick = {}) {
  if (data?.error) return `<p class="banner" role="alert">${esc(data.error)}</p>`;
  const rows = data?.runs || [];
  const m = data?.median || {};
  const median = `median ${usd(m.usd)} over ${m.over ?? 0} run${m.over === 1 ? '' : 's'}${m.excluded ? ` (${m.excluded} excluded: partial or unpriced)` : ''}`;
  const problems = (data?.projects || []).filter((p) => !p.available || p.error).map((p) => `<li>${esc(p.name)}: ${p.available ? esc(p.error) : 'unavailable'}</li>`);
  return `<p class="est">${esc(data?.label)}</p>
${rows.length ? `<h3>All runs</h3>
<p>${esc(data.totals?.runs ?? rows.length)} runs · ${usd(data.totals?.usd)} · ${median} · cache hit rate <b>${pct(data.cache_hit_rate)}</b></p>
${ledgerTable({ ...data, runs: rows }, pick)}` : '<p class="empty">No runs with cost data yet.</p>'}
${problems.length ? `<ul class="problems">${problems.join('')}</ul>` : ''}
${pick.error ? `<p class="banner" role="alert">${esc(pick.error)}</p>` : ''}
${run ? runBlock(run, pick) : rows.length ? '<p class="empty">Select a run to see its cost by stage and model.</p>' : ''}`;
}

/**
 * One Economics panel on `el`. Nothing is requested while it is closed or after `stop()`. `all` loads
 * `<apiBase>/projects/economics` (the All-projects view) and a chosen row's run from `baseOf(row.project)`;
 * otherwise `<apiBase>/economics` and `<apiBase>/runs/:id`. `api(path)` is the token-carrying request function.
 */
export function createEconomics({ apiBase, api, el, all = false, baseOf = () => apiBase, onClose = () => {} }) {
  let [stopped, opened, data, run, pick, gen] = [false, false, null, null, {}, 0];
  const paint = () => {
    el.innerHTML = `<div class="d-head"><b class="title">Economics</b><button class="close" data-econ-close="1" aria-label="Close">×</button></div>
${data ? renderEconomics(data, run, pick) : '<p class="empty">Loading…</p>'}`;
  };
  async function load() {
    const mine = ++gen;
    let v;
    try { v = await api(all ? `${apiBase}/projects/economics` : `${apiBase}/economics`); } catch (e) { v = { error: e.message }; }
    if (stopped || !opened || mine !== gen) return;
    data = v;
    paint();
  }
  async function select(id, project) {
    const base = all ? (project ? baseOf(project) : null) : apiBase;
    if (!base) return;
    const mine = gen;
    pick = { run: id, project: project ?? null };
    let [next, error] = [null, null];
    try { next = (await api(`${base}/runs/${encodeURIComponent(id)}`)).board?.economics ?? null; } catch (e) { error = e.message; }
    if (stopped || !opened || mine !== gen) return;
    [run, pick] = [next, { ...pick, error }];
    paint();
  }
  const close = () => { opened = false; gen++; el.hidden = true; el.innerHTML = ''; };
  return {
    isOpen: () => opened && !stopped,
    open() {
      if (stopped || opened) return;
      [opened, data, run, pick] = [true, null, null, {}];
      el.hidden = false;
      paint();
      load();
    },
    /** Loads again while open (the board changed); a no-op when closed. */
    refresh() {
      if (stopped || !opened) return;
      load();
      if (pick.run) select(pick.run, pick.project);
    },
    click(d) {
      if (stopped || !opened) return;
      if (d.econClose !== undefined) { close(); onClose(); } else if (d.run !== undefined) select(String(d.run), d.project);
    },
    close() { if (!stopped && opened) { close(); onClose(); } },
    stop() { stopped = true; close(); },
  };
}
