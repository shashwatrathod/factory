// The top bar of the central page: the model behind the project switcher and the HTML for it.
// Plain browser JavaScript, no dependencies, pure (no DOM): the page wiring is in board.js.
// The active project lives in `location.hash`: `#p=<id>` is a project, no hash or `#all` is All projects.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** The project id syntax the server enforces: `<slug>-<6 hex>`, lower case, at most 60 characters. */
export const isProjectId = (id) => typeof id === 'string' && id.length <= 60 && /^[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{6}$/.test(id);

/**
 * What a hash asks for: `{view:'all'}` for none, `#`, `#all` or an unrelated hash, `{view:'project',id}` for a
 * well-formed id (other parameters are ignored), `{view:'all',invalid:true}` for an id that fails the syntax or
 * cannot be decoded. Never throws.
 */
export function parseHash(hash) {
  const param = String(hash ?? '').replace(/^#/, '').split('&').find((p) => p.startsWith('p='));
  if (param === undefined) return { view: 'all' };
  let id = null;
  try { id = decodeURIComponent(param.slice(2)); } catch { /* undecodable: invalid below */ }
  return isProjectId(id) ? { view: 'project', id } : { view: 'all', invalid: true };
}

/** `/api/p/<id>` for a project in central mode, else `/api` (single-project mode, and the All view). */
export const apiBaseFor = (mode, id) => (mode === 'central' && id ? `/api/p/${id}` : '/api');

/** The project list. The page's one request outside a project's `apiBase`; `api` is `makeApi`'s function. */
export const loadProjects = (api) => api('/api/projects');

/**
 * The bar's model from a `/api/projects` payload and a parsed hash. An id that is unknown, malformed or not
 * available shows the All view with a notice; an unavailable project is listed but cannot be selected.
 */
export function buildNav(payload, hash = { view: 'all' }) {
  const mode = payload?.mode === 'single' ? 'single' : 'central';
  const list = payload?.projects || [];
  if (mode === 'single') {
    const items = list.slice(0, 1).map((p) => ({ ...item(p), active: true }));
    return { mode, items, allActive: false, activeId: items[0]?.id ?? null, notice: null };
  }
  const found = hash.view === 'project' ? list.find((p) => p.id === hash.id) : null;
  const ok = found && found.available !== false;
  let notice = null;
  if (hash.invalid || (hash.view === 'project' && !found)) notice = 'Project not found';
  else if (found && !ok) notice = "This project's folder is not available";
  const activeId = ok ? found.id : null;
  return { mode, items: list.map((p) => ({ ...item(p), active: p.id === activeId })), allActive: !activeId, activeId, notice };
}

const item = (p) => ({
  id: p.id, name: p.name, available: p.available !== false, running: p.running || 0, needs_you: p.needs_you || 0, active: false, unavailable: p.available === false,
});

/** What the page shows for a nav model: one key per view, so a switch is a change of key. */
export function viewOf(model) {
  if (model.mode === 'single') return { key: 'single', apiBase: apiBaseFor('single'), all: false };
  if (model.activeId) return { key: model.activeId, apiBase: apiBaseFor('central', model.activeId), all: false };
  return { key: 'all', apiBase: apiBaseFor('central'), all: true };
}

const counts = (i) => [i.running ? `${i.running} running` : '', i.needs_you ? `${i.needs_you} needs you` : ''].filter(Boolean);

function tab(i) {
  const label = esc(i.name);
  if (i.unavailable) return `<li><span class="nav-tab off" aria-disabled="true">${label} <small>unavailable</small></span></li>`;
  const marks = [i.running ? `<span class="chip run">${i.running} running</span>` : '', i.needs_you ? `<span class="chip amber">${i.needs_you} needs you</span>` : ''].join('');
  // A link only for an id that passes the syntax.
  if (!isProjectId(i.id)) return `<li><span class="nav-tab">${label} ${marks}</span></li>`;
  return `<li><a class="nav-tab${i.active ? ' on' : ''}" href="#p=${esc(i.id)}"${i.active ? ' aria-current="page"' : ''}>${label} ${marks}</a></li>`;
}

function option(i) {
  const text = esc([i.name, ...(i.unavailable ? ['unavailable'] : counts(i))].join(' · '));
  const value = isProjectId(i.id) ? ` value="${esc(i.id)}"` : '';
  return `<option${value}${i.unavailable || !value ? ' disabled' : ''}${i.active ? ' selected' : ''}>${text}</option>`;
}

/** The bar: a tab list for wide screens and a select for narrow ones (board.css shows one of them). Empty in single-project mode. */
export function renderNav(model) {
  if (model.mode === 'single') return '';
  const all = `<li><a class="nav-tab${model.allActive ? ' on' : ''}" href="#all"${model.allActive ? ' aria-current="page"' : ''}>All projects</a></li>`;
  const notice = model.notice ? `<p class="nav-notice" role="status">${esc(model.notice)}</p>` : '';
  return `<p class="group">Projects</p><ul class="nav-tabs">${all}${model.items.map(tab).join('')}</ul>
<select class="nav-select" aria-label="Project"><option value="all"${model.allActive ? ' selected' : ''}>All projects</option>${model.items.map(option).join('')}</select>${notice}`;
}
