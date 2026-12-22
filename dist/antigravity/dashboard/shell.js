// The shell around the views: the sidebar's menu, the address, the tab title and the page-state messages.
// Plain browser JavaScript, no dependencies, pure (no DOM): the page wiring is in board.js.
// The address is `#p=<id>&v=<view>&run=<run id>`, without `p` in single-project mode. nav.js reads `p`.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const VIEWS = ['runs'];

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

/**
 * `{view, run}` of a hash. An unknown view is Runs. `run` is null when absent, and for `.` and `..`, which a URL
 * would resolve to another path. Never throws.
 */
export function parseAddress(hash) {
  const params = String(hash ?? '').replace(/^#/, '').split('&');
  const get = (key) => decode(params.find((p) => p.startsWith(`${key}=`))?.slice(key.length + 1) ?? '');
  const [view, run] = [get('v'), get('run')];
  return { view: VIEWS.includes(view) ? view : VIEWS[0], run: run && run !== '.' && run !== '..' ? run : null };
}

export const formatAddress = ({ project = null, view = VIEWS[0], run = null }) =>
  `#${project ? `p=${encodeURIComponent(project)}&` : ''}v=${view}${run ? `&run=${encodeURIComponent(run)}` : ''}`;

export const tabTitle = (name, needs) => `${needs ? `(${needs}) ` : ''}${name ? `${name} · ` : ''}Factory`;

const ICON_RUNS = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2" y="2.5" width="3.4" height="11" rx="1"/><rect x="6.6" y="2.5" width="3.4" height="7" rx="1"/><rect x="11.2" y="2.5" width="2.8" height="9" rx="1"/></svg>';

/** The sidebar's views for one project; nothing on All projects, because they belong to one project. */
export function renderMenu({ all = false, project = null, cards = [] }) {
  if (all) return '';
  const open = cards.filter((c) => c.state !== 'done').length;
  return `<a class="item on" data-k="v-runs" aria-current="page" href="${esc(formatAddress({ project }))}">${ICON_RUNS}Runs${open ? `<span class="n">${open}</span>` : ''}</a>`;
}

/** The server's answer to a token it does not know. */
export const BAD_TOKEN = 'missing or wrong token';
export const errorText = (message) => (message === BAD_TOKEN ?'This link is out of date. Open the address printed by the dashboard command.' : message);

/** `at` is when the shown content was made (ms); the time is in the browser's zone. */
export function stoppedText(at) {
  const d = new Date(at);
  const hhmm = [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  return `The dashboard server stopped. This is what it showed at ${hhmm}.`;
}
