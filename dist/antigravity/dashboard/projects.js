// The All projects view: what needs you across projects, what is running, and what each project cost today.
// Plain browser JavaScript, no dependencies. `buildOverview` and `renderOverview` are pure; everything inserted is
// escaped, and a link is only `#p=<id>` (an id that passes the syntax) or an `https://` PR url.
// There are no decision controls here: decisions are made in the project view.

import { ASK, needsOf } from './icons.js';
import { isProjectId } from './nav.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);
const usd = (n) => (typeof n === 'number' && Number.isFinite(n) ? `$${n.toFixed(2)}` : 'n/a');

/** `<apiBase>/board` of every available project; a fetch that fails is that project's `{error}` and nothing else. */
export async function loadBoards(api, projects, baseOf) {
  const out = {};
  const wanted = projects.filter((p) => p.available !== false && isProjectId(p.id));
  await Promise.all(wanted.map(async (p) => {
    try { out[p.id] = await api(`${baseOf(p.id)}/board`); } catch (e) { out[p.id] = { error: e.message }; }
  }));
  return out;
}

/** What a card needs, as a short line: the gate to approve, the PR to review, or the reason it stopped. */
const needText = (c, n) => (n.kind === 'gate' ? `approve ${n.gate}` : n.kind === 'pr' ? 'review PR' : n.kind === 'answer' ? ASK : n.reason || c.state || n.kind);

/**
 * The view's model. `projects` is the server's project list, `boards` maps a project id to its board or `{error}`,
 * `now` is ms. Needs-you rows and running rows follow registry order, then card order.
 */
export function buildOverview(projects, boards, now) {
  const model = { needs: [], running: [], projects: [], total: 0, count: projects.length, empty: projects.length === 0 };
  for (const p of projects) {
    const b = boards?.[p.id];
    const error = b?.error ? String(b.error) : p.error ? String(p.error) : null;
    model.projects.push({
      id: p.id, name: p.name, state: p.available === false ? 'unavailable' : error ? 'error' : 'ok',
      running: p.running || 0, needs_you: p.needs_you || 0, cost_today_usd: p.cost_today_usd ?? null, error: p.available === false ? null : error,
    });
    if (typeof p.cost_today_usd === 'number') model.total += p.cost_today_usd;
    if (p.available === false || !b || b.error) continue;
    for (const c of b.cards || []) {
      const base = { project: p.id, name: p.name, id: c.id, issue: c.issue, title: c.title };
      const n = needsOf(c);
      if (n) model.needs.push({ ...base, kind: n.kind, text: needText(c, n), url: n.url ?? null });
      if (c.state === 'active') model.running.push({ ...base, live: c.live?.text || null, age: Date.parse(c.started) ? now - Date.parse(c.started) : null });
    }
  }
  return model;
}

const link = (id, name) => (isProjectId(id) ? `<a href="#p=${esc(id)}">${esc(name)}</a>` : esc(name));
const heading = (r) => `${r.issue ? `#${esc(r.issue)} ` : ''}${esc(r.title)}`;
const minutes = (ms) => (ms === null ? '' : ms < 60000 ? `${Math.max(0, Math.floor(ms / 1000))}s` : `${Math.floor(ms / 60000)}m`);

function needRow(n) {
  const url = https(n.url);
  const what = n.kind === 'pr'
    ? `<span class="what">review PR</span> ${url ? `<a href="${esc(url)}" target="_blank" rel="noreferrer">Open on GitHub</a>` : n.url ? `<code>${esc(n.url)}</code>` : ''}`
    : `<span class="what${n.kind === 'blocked' ? ' bad' : ''}">${esc(n.text)}</span>`;
  return `<li class="need">${link(n.project, n.name)} <b>${heading(n)}</b> ${what}</li>`;
}

function projectRow(p) {
  if (p.state === 'unavailable') return `<tr><td>${esc(p.name)}</td><td colspan="3" class="bad">unavailable (folder not found)</td></tr>`;
  const error = p.error ? ` <span class="mark bad">${esc(p.error)}</span>` : '';
  return `<tr><td>${link(p.id, p.name)}${error}</td><td>${p.running} running</td><td>${p.needs_you} needs you</td><td>${usd(p.cost_today_usd)}</td></tr>`;
}

/** The view as HTML. */
export function renderOverview(model) {
  if (model.empty) return '<section class="overview"><p class="empty">No projects registered. Run <code>factoryctl projects add</code> in a repository.</p></section>';
  const needs = model.needs.length ? `<ul class="ov-list">${model.needs.map(needRow).join('\n')}</ul>` : '<p class="empty">Nothing needs you.</p>';
  const running = model.running.length
    ? `<ul class="ov-list">${model.running.map((r) => `<li>${link(r.project, r.name)} <b>${heading(r)}</b> <span class="live">${esc(r.live || 'running')}</span> <span class="time">${minutes(r.age)}</span></li>`).join('\n')}</ul>`
    : '<p class="empty">No agents running.</p>';
  const total = `${usd(model.total)} today across ${model.count} project${model.count === 1 ? '' : 's'}`;
  return `<section class="overview">
<h2 class="amber">Needs you (${model.needs.length})</h2>
${needs}
<h2>Running</h2>
${running}
<h2>Projects</h2>
<div class="scroll"><table><tbody>
${model.projects.map(projectRow).join('\n')}</tbody></table></div>
<p class="ov-total"><b>${total}</b> <small>estimate</small></p>
</section>`;
}
