const token = new URLSearchParams(location.search).get('t') || '';
const $ = (id) => document.getElementById(id);

const state = { runs: [], selected: null, detail: null, tab: 'artifacts', files: [], log: null, comments: {} };

async function api(path, options = {}) {
  const res = await fetch(`api/${path}`, { ...options, headers: { 'x-factory-token': token, ...options.headers } });
  const type = res.headers.get('content-type') || '';
  const body = type.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/* Markdown: everything is escaped first, and only the tags below are ever produced. */
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => escape(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');

function markdown(text) {
  const out = [];
  const lines = text.split('\n');
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
  let list = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      closeList();
      const code = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      out.push(`<pre><code>${escape(code.join('\n'))}</code></pre>`);
    } else if (line.trim().startsWith('|') && /^[\s|:-]+$/.test(lines[i + 1] || '')) {
      closeList();
      out.push(`<div class="scroll"><table><thead><tr>${cells(line).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>`);
      for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) out.push(`<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`);
      i--;
      out.push('</tbody></table></div>');
    } else if (/^#{1,6}\s/.test(line)) {
      closeList();
      const level = Math.min(6, line.match(/^#+/)[0].length + 2);
      out.push(`<h${level}>${inline(line.replace(/^#+\s*/, ''))}</h${level}>`);
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      const kind = /^\s*\d/.test(line) ? 'ol' : 'ul';
      if (list !== kind) { closeList(); list = kind; out.push(`<${kind}>`); }
      out.push(`<li>${inline(line.replace(/^\s*([-*]|\d+\.)\s+/, ''))}</li>`);
    } else if (line.trim()) {
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    } else closeList();
  }
  closeList();
  return out.join('\n');
}

const age = (ts) => {
  const s = Math.max(0, (Date.now() - new Date(ts)) / 1000);
  return s < 90 ? `${Math.round(s)}s` : s < 5400 ? `${Math.round(s / 60)}m` : s < 129600 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
};

const chip = (status, label = status) => el('span', { class: `chip s-${status}` }, label.replaceAll('_', ' '));

async function decide(run, gate, decision) {
  const comment = state.comments[`${run}/${gate}`] || '';
  if (decision === 'reject' && !comment.trim()) return alertBanner('Write a comment saying what to change, then press Request changes.');
  try {
    await api(`gates/${encodeURIComponent(run)}/${gate}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ decision, comment }) });
    delete state.comments[`${run}/${gate}`];
    alertBanner('');
    await refresh();
  } catch (e) {
    alertBanner(e.message);
  }
}

function alertBanner(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

function renderNeeds() {
  const items = [];
  for (const run of state.runs) {
    for (const gate of run.gates.filter((g) => g.status === 'pending' && run.status === 'awaiting_human')) {
      const key = `${run.id}/${gate.name}`;
      const box = el('textarea', { rows: 2, id: `c-${key}`, placeholder: 'Comment (required to request changes)', 'aria-label': 'Comment', oninput: (e) => { state.comments[key] = e.target.value; } });
      box.value = state.comments[key] || '';
      items.push(el('div', { class: 'card need' },
        el('button', { class: 'link', onclick: () => select(run.id, gate.artifact) }, `${gate.name} gate: ${run.task}`),
        box,
        el('div', { class: 'row' },
          el('button', { class: 'primary', onclick: () => decide(run.id, gate.name, 'approve') }, 'Approve'),
          el('button', { onclick: () => decide(run.id, gate.name, 'reject') }, 'Request changes'))));
    }
    if (run.status === 'pr_open') {
      items.push(el('div', { class: 'card need' },
        el('button', { class: 'link', onclick: () => select(run.id) }, `Review PR: ${run.task}`),
        /^https:\/\//.test(run.pr || '') ? el('a', { href: run.pr, target: '_blank', rel: 'noreferrer' }, 'Open on GitHub') : el('code', {}, run.pr || '')));
    }
    if (run.status === 'blocked') {
      items.push(el('div', { class: 'card need' },
        el('button', { class: 'link', onclick: () => select(run.id) }, `Blocked: ${run.task}`),
        el('small', {}, run.reason || '')));
    }
  }
  $('needs').replaceChildren(...(items.length ? items : [el('p', { class: 'empty' }, 'Nothing is waiting on you.')]));
}

function renderRuns() {
  $('runs').replaceChildren(...(state.runs.length ? state.runs.map((run) => {
    const active = run.stages.find((s) => ['running', 'gated'].includes(s.status));
    return el('button', { class: `card run${run.id === state.selected ? ' selected' : ''}`, onclick: () => select(run.id) },
      el('strong', {}, run.issue ? `#${run.issue} ` : '', run.task),
      el('span', { class: 'row' }, chip(run.status), el('small', {}, `${active ? `${active.id} · ` : ''}${age(run.created)}`)));
  }) : [el('p', { class: 'empty' }, 'No runs yet. Start one with /factory:run.')]));
}

/** Pairs SubagentStart and SubagentStop events into one row per agent. */
function agentRows(events) {
  const rows = new Map();
  for (const e of events) {
    const key = e.agent_id || (e.type.startsWith('hook.Subagent') ? e.agent : null);
    if (!key) continue;
    const row = rows.get(key) || { agent: e.agent || 'agent', start: e.ts, end: null, last: '', model: '' };
    if (e.type === 'hook.SubagentStop') row.end = e.ts;
    if (e.data?.tool) row.last = `${e.data.tool} ${e.data.command || e.data.file || ''}`;
    if (e.model) row.model = e.model;
    rows.set(key, row);
  }
  return [...rows.values()];
}

const TABS = {
  artifacts(d) {
    const files = d.artifacts.filter((f) => f.endsWith('.md'));
    if (!files.length) return el('p', { class: 'empty' }, 'No documents yet.');
    if (!state.files.some((f) => files.includes(f))) state.files = [files.find((f) => f === 'arch/ARCHITECTURE.md') || files[0]];
    const group = (prefix) => files.filter((f) => f.startsWith(prefix));
    const pick = (list) => { state.files = list; renderDetail(); };
    const picker = el('div', { class: 'row wrap' },
      files.map((f) => el('button', { class: state.files.length === 1 && state.files[0] === f ? 'tab on' : 'tab', onclick: () => pick([f]) }, f)),
      ['arch/approach-', 'arch/critique-'].filter((p) => group(p).length > 1)
        .map((p) => el('button', { class: 'tab', onclick: () => pick(group(p)) }, `compare ${p.slice(5, -1)}s`)));
    const panes = el('div', { class: 'panes' });
    for (const file of state.files) {
      const pane = el('article', { class: 'card doc' }, el('small', {}, file));
      panes.append(pane);
      api(`runs/${d.id}/artifact?path=${encodeURIComponent(file)}`).then((text) => {
        const body = el('div');
        body.innerHTML = markdown(text);
        pane.append(body);
      }).catch((e) => pane.append(el('p', {}, e.message)));
    }
    return el('div', {}, picker, panes);
  },
  gates(d) {
    return el('div', {},
      d.verdicts.map((v) => el('pre', { class: `verdict s-${v.status}` }, v.line)),
      d.stages.filter((s) => s.verdict).map((s) => el('div', { class: 'card' }, el('strong', {}, `${s.id}: ${s.verdict.verdict}`), el('p', {}, s.verdict.findings || ''))),
      d.revert_check ? el('pre', { class: 'verdict' }, `REVERT_CHECK: ${d.revert_check.result} (${d.revert_check.detail})`) : null,
      d.gates.map((g) => el('p', {}, `Approval "${g.name}": ${g.status}${g.by ? ` by ${g.by}` : ''}${g.comment ? ` — ${g.comment}` : ''}`)),
      !d.verdicts.length && !d.gates.length ? el('p', { class: 'empty' }, 'No gate results yet.') : null);
  },
  agents(d) {
    const rows = agentRows(d.events);
    if (!rows.length) return el('p', { class: 'empty' }, 'No subagent activity recorded yet.');
    return el('div', { class: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ['Agent', 'Model', 'Started', 'State', 'Last tool'].map((h) => el('th', {}, h)))),
      el('tbody', {}, rows.map((r) => el('tr', {}, el('td', {}, r.agent), el('td', {}, r.model || '—'), el('td', {}, `${age(r.start)} ago`), el('td', {}, chip(r.end ? 'ok' : 'running', r.end ? 'finished' : 'running')), el('td', { class: 'mono' }, r.last))))));
  },
  sandbox(d) {
    const logs = d.artifacts.filter((f) => f.startsWith('logs/'));
    const running = el('div', {}, el('p', { class: 'empty' }, 'Checking containers…'));
    api('sandbox').then((list) => running.replaceChildren(...(list.length
      ? list.map((c) => el('p', { class: 'mono' }, `${c.Names} · ${c.Image} · ${c.Status}`))
      : [el('p', { class: 'empty' }, 'No containers running.')])));
    const output = el('pre', { class: 'log' });
    if (state.log && logs.includes(state.log)) {
      api(`runs/${d.id}/artifact?tail=200&path=${encodeURIComponent(state.log)}`).then((t) => { output.textContent = t; output.scrollTop = output.scrollHeight; });
    }
    return el('div', {}, running,
      el('div', { class: 'row wrap' }, logs.map((f) => el('button', { class: f === state.log ? 'tab on' : 'tab', onclick: () => { state.log = f; renderDetail(); } }, f.slice(5)))),
      state.log && logs.includes(state.log) ? output : null);
  },
  events(d) {
    return el('ol', { class: 'events' }, d.events.slice(-150).reverse().map((e) => el('li', {},
      el('time', {}, new Date(e.ts).toLocaleTimeString()), ' ',
      el('strong', {}, e.type), ' ',
      el('span', { class: 'mono' }, [e.stage, e.agent, e.data?.tool, e.data?.command || e.data?.file || e.data?.line || e.data?.reason].filter(Boolean).join(' · ')))));
  },
};

function renderDetail() {
  const d = state.detail;
  if (!d) return;
  const facts = [d.id, d.branch, `arch needed: ${d.arch_needed ?? 'undecided'}`, d.slices > 1 ? `slice ${d.slice}/${d.slices}` : null, d.unattended ? 'unattended' : null];
  $('detail').replaceChildren(...[
    el('h2', {}, d.issue ? `#${d.issue} ` : '', d.task),
    el('p', { class: 'meta' }, chip(d.status), ' ', facts.filter(Boolean).join(' · ')),
    d.reason ? el('p', { class: 'banner' }, d.reason) : null,
    el('ol', { class: 'pipeline', 'aria-label': 'Pipeline' }, d.stages.map((s) => el('li', { class: `s-${s.status}` },
      el('strong', {}, s.id),
      el('span', {}, s.status === 'gated' ? 'your approval' : s.status),
      s.iterations > 1 ? el('small', {}, `×${s.iterations}`) : null))),
    el('nav', { class: 'row' }, Object.keys(TABS).map((t) => el('button', { class: t === state.tab ? 'tab on' : 'tab', onclick: () => { state.tab = t; renderDetail(); } }, t))),
    TABS[state.tab](d),
  ].filter(Boolean));
}

async function select(id, artifact) {
  if (state.selected !== id) Object.assign(state, { files: [], log: null });
  state.selected = id;
  if (artifact) Object.assign(state, { tab: 'artifacts', files: [artifact] });
  state.detail = await api(`runs/${id}`);
  renderRuns();
  renderDetail();
}

async function refresh() {
  const data = await api('runs');
  state.runs = data.runs;
  $('repo').textContent = data.repo;
  alertBanner(data.error || '');
  const waiting = data.runs.filter((r) => r.status === 'pr_open').length;
  $('queue').textContent = data.review_queue_max === null ? '' : `review queue ${waiting}/${data.review_queue_max}`;
  // Re-rendering would steal focus from a comment being typed.
  if (document.activeElement?.tagName !== 'TEXTAREA') renderNeeds();
  if (!state.selected && data.runs.length) return select(data.runs[0].id);
  renderRuns();
  if (state.selected) {
    state.detail = await api(`runs/${state.selected}`);
    renderDetail();
  }
}

let pending = null;
const schedule = () => { clearTimeout(pending); pending = setTimeout(() => refresh().catch((e) => alertBanner(e.message)), 250); };

const source = new EventSource(`api/events?t=${encodeURIComponent(token)}`);
source.onopen = () => { $('live').textContent = 'live'; schedule(); };
source.onmessage = schedule;
source.onerror = () => { $('live').textContent = 'disconnected'; };
refresh().catch((e) => alertBanner(`${e.message}. Open the URL printed by the dashboard command, including ?t=…`));
