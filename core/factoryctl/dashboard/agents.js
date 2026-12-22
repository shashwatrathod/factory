// The agents of a run as rows with time lanes, used by the Agents view and by the run panel.
// Plain browser JavaScript, no dependencies, pure (no DOM). Every function returning HTML escapes what it inserts.

import { cardState, glyph } from './icons.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const ms = (t) => Date.parse(t);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** 38m 12s, 1h 04m, 9s. */
export function duration(n) {
  const s = Math.max(0, Math.floor(n / 1000));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  return m ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
}

/** One unit, rounded down: 4s, 14m, 8h, 2d. */
const short = (n) => {
  const s = Math.max(0, Math.floor(n / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};

export const differs = (seen, configured) => !!(seen && configured && !String(seen).toLowerCase().includes(String(configured).toLowerCase()));

/** The model configured for the agent's stage: its column's, else the card's column's. */
function configuredModel(a, card, columns = []) {
  return (columns.find((c) => (c.stages || []).includes(a.stage)) || columns.find((c) => c.id === card?.column))?.model ?? null;
}

const PHRASES = { triager: 'Sorting the task', architect: 'Choosing an approach', proposer: 'Arguing for one approach', specifier: 'Writing the spec', verifier: 'Checking the work', critic: 'Second review' };

/** What an agent is doing, in plain words. `slices` is the run's number of slices. */
export function agentWords(a, slices, now) {
  if (a.state === 'stale') return `No signal for ${Math.max(0, Math.floor((now - ms(a.last_seen)) / 60000))} min`;
  if (a.state === 'done') return 'Finished';
  if (a.state === 'ended') return 'Did not finish';
  if (a.role === 'implementer') {
    if (a.stage === 'revise') return 'Making the changes you asked for';
    if (a.round > 1) return 'Fixing what was rejected';
    return slices > 1 ? `Building slice ${a.slice} of ${slices}` : 'Building';
  }
  return Object.hasOwn(PHRASES, a.role) ? PHRASES[a.role] : cap(String(a.stage || a.role || 'Working'));
}

const began = (a) => ms(a.started || a.last_seen);

/** agent_id to the role's name, numbered by start order when a run has it twice (proposers always are). */
function names(agents) {
  const role = (a) => String(a.role || a.agent || 'agent');
  const total = {};
  for (const a of agents) total[role(a)] = (total[role(a)] || 0) + 1;
  const seen = {};
  return new Map([...agents].sort((a, b) => began(a) - began(b)).map((a) => {
    const r = role(a);
    seen[r] = (seen[r] || 0) + 1;
    return [a.agent_id, `${cap(r)}${total[r] > 1 || r === 'proposer' ? ` ${seen[r]}` : ''}`];
  }));
}

// ---- lanes -------------------------------------------------------------------------------------

const PAUSE = 600000; // longer than this with no agent working is drawn as a break
const BREAK = 6; // a break's share of the lane, in percent

/**
 * The shared time scale of one run's lanes: `x(t)` is a percentage. Stretches over 10 minutes with no agent working
 * become short breaks. A quiet agent is not working. `live` ends the scale at `now`. Null when nothing has a start.
 */
function timeline(agents, now, live) {
  const spans = agents.filter((a) => a.started)
    .map((a) => [ms(a.started), a.state === 'running' ? now : ms(a.ended ?? a.last_seen)])
    .sort((a, b) => a[0] - b[0]);
  if (!spans.length) return null;
  const end = live ? now : Math.max(...spans.map((s) => s[1]));
  const busy = [];
  for (const [from, to] of spans) {
    const last = busy.at(-1);
    if (last && from - last[1] <= PAUSE) last[1] = Math.max(last[1], to);
    else busy.push([from, Math.max(from, to)]);
  }
  if (end - busy.at(-1)[1] <= PAUSE) busy.at(-1)[1] = Math.max(busy.at(-1)[1], end);
  else busy.push([end, end]);
  const gap = busy.length > 1 ? Math.min(BREAK, 40 / (busy.length - 1)) : 0;
  const scale = (100 - gap * (busy.length - 1)) / (busy.reduce((s, [a, b]) => s + b - a, 0) || 1);
  const x = (t) => {
    let at = 0;
    for (let i = 0; ; i++) {
      const [from, to] = busy[i];
      const next = busy[i + 1]?.[0];
      if (next === undefined || t <= to) return at + Math.max(0, Math.min(t, to) - from) * scale;
      at += (to - from) * scale;
      if (t < next) return at + (gap * (t - to)) / (next - to);
      at += gap;
    }
  };
  const breaks = busy.slice(1).map(([from], i) => ({ x: x(busy[i][1]), width: gap, label: `${short(from - busy[i][1])} pause` }));
  return { x, start: spans[0][0], end, live, breaks };
}

const pc = (n) => `${Math.round(n * 100) / 100}%`;
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** One agent's bar: grey when finished, light up to "now" when working, stopping with a dashed tail when quiet. */
function lane(a, tl, events) {
  if (!a.started || !tl) return '<span class="no-start">Start not recorded</span>';
  const kind = a.state === 'running' ? 'run' : a.state === 'stale' ? 'quiet' : 'done';
  const to = tl.x(kind === 'run' ? tl.end : ms(a.ended ?? a.last_seen));
  const width = Math.max(0.8, to - tl.x(ms(a.started)));
  const x = Math.min(tl.x(ms(a.started)), 100 - width);
  const notches = events.filter((e) => e.type === 'hook.PreToolUse' && e.agent_id === a.agent_id)
    .map((e) => `<rect class="notch" x="${pc(tl.x(ms(e.ts)))}" y="6" width="1.5" height="8"/>`).join('');
  const breaks = tl.breaks.map((b) => `<rect class="break" x="${pc(b.x)}" y="0" width="${pc(b.width)}" height="20"><title>${b.label}</title></rect>`).join('');
  const silent = kind === 'quiet' ? `<line class="silent" x1="${pc(x + width)}" x2="100%" y1="10" y2="10" stroke-dasharray="3 4"/>` : '';
  return `<svg class="lane" width="100%" height="20" aria-hidden="true"><title>Only the last 300 events of a run have notches</title><line class="base" x1="0" x2="100%" y1="10" y2="10"/>${breaks}<rect class="bar ${kind}" x="${pc(x)}" y="4" width="${pc(width)}" height="12" rx="3"/>${notches}${silent}</svg>`;
}

const text = (x, anchor, label) => `<text x="${x}" y="14" text-anchor="${anchor}">${esc(label)}</text>`;

// A character's share of the narrowest lane that labels its breaks (6px of 180; board.css hides them below that).
const CHAR = (100 * 6) / 180;
const GAP = 2;

/**
 * The breaks' labels in order, between `free` and `limit` (what the labels at both ends leave). One sits over its
 * break, or beside it near an end. One that fits nowhere close is shortened to its length, else left out: the
 * break's tooltip in each lane still has it.
 */
function pauses(breaks, free, limit) {
  return breaks.map((b) => {
    const mid = b.x + b.width / 2;
    for (const label of [b.label, b.label.split(' ')[0]]) {
      const width = label.length * CHAR;
      let [anchor, x, left] = ['middle', mid, mid - width / 2];
      if (mid > 80) {
        x = Math.min(b.x, 88, limit);
        [anchor, left] = ['end', x - width];
      } else if (mid < 24) {
        x = Math.max(b.x + b.width, 24, free);
        [anchor, left] = ['start', x];
      }
      // In order, clear of its neighbours, and not so far from its break that it reads as another's.
      const near = left - (b.x + b.width) <= 25 && b.x - (left + width) <= 25;
      if (left >= free && left + width <= limit && near) {
        free = left + width + GAP;
        return `<g class="pause">${text(pc(x), anchor, label)}</g>`;
      }
    }
    return '';
  });
}

/** The lanes' time labels: where the scale starts and ends, and how long each break was. */
function axis(tl) {
  if (!tl) return '';
  const begin = tl.live ? `${short(tl.end - tl.start)} ago` : clock(tl.start);
  const end = tl.live ? 'now' : clock(tl.end);
  const scale = [
    `<g class="begin">${text('0', 'start', begin)}</g>`,
    ...pauses(tl.breaks, begin.length * CHAR + GAP, 100 - end.length * CHAR - GAP),
    text('100%', 'end', end),
  ].join('');
  return `<li class="arow axis" aria-hidden="true"><span></span><span class="lanebox"><svg class="lane" width="100%" height="20">${scale}</svg></span><span class="last">Last action</span><span class="time">Time</span><span class="usd">Cost</span></li>`;
}

// ---- rows --------------------------------------------------------------------------------------

const GLYPHS = { running: ['running', 'Running'], stale: ['quiet', 'No signal'], done: ['ok', 'Finished'] };

function costCell(usd) {
  if (typeof usd !== 'number' || !Number.isFinite(usd)) return '<span class="usd">cost unknown</span>';
  const text = usd > 0 && usd < 0.005 ? '&lt;$0.01' : `~$${usd.toFixed(2)}`;
  return `<span class="usd" title="$${usd.toFixed(4)}">${text}</span>`;
}

/**
 * The agents of one run (`GET <apiBase>/runs/:id`) as a list of lanes, finished ones included. Each row is one
 * button that covers it and carries `data-agent`. `card` is the run's card, else the detail's own.
 */
export function agentRows(d, { columns, now, card = d.board?.card }) {
  const agents = d.board?.agents || [];
  const live = d.status === 'running' || agents.some((a) => a.state === 'running' || a.state === 'stale');
  const tl = timeline(agents, now, live);
  const name = names(agents);
  const rows = agents.map((a) => {
    const [kind, label] = GLYPHS[a.state] || ['wait', 'Not finished'];
    const conf = configuredModel(a, card, columns);
    const tip = a.model_seen ? `model ${a.model_seen}${differs(a.model_seen, conf) ? ` · differs from configured (${conf})` : ''}` : '';
    const ago = a.state === 'running' || a.state === 'stale' ? `${short(now - ms(a.last_seen))} ago` : '';
    return `<li class="arow ${kind}" data-agent="${esc(a.agent_id)}" data-run="${esc(d.id)}"${tip ? ` title="${esc(tip)}"` : ''}>
<div class="who">${glyph(kind, label)}<span class="name"><button type="button" class="hit" data-k="a-${esc(d.id)}-${esc(a.agent_id)}">${esc(name.get(a.agent_id))}</button><small>${esc(agentWords(a, d.slices, now))}</small></span></div>
<span class="lanebox">${lane(a, tl, d.events || [])}</span><span class="last">${ago}</span><span class="time">${a.ms ? duration(a.ms) : '—'}</span>${costCell(a.usd)}</li>`;
  });
  return `<ul class="lanes">${axis(tl)}\n${rows.join('\n')}</ul>`;
}

// ---- the Agents view ---------------------------------------------------------------------------

const MAX_RUNS = 6;
const running = (board) => (board.cards || []).filter((c) => c.status === 'running');

/** The cards whose runs the Agents view shows and asks for: the 6 newest running, those with a quiet agent first. */
export const shownRuns = (board) => running(board)
  .sort((a, b) => String(b.started).localeCompare(String(a.started)))
  .slice(0, MAX_RUNS)
  .sort((a, b) => Number(b.live?.stale > 0) - Number(a.live?.stale > 0));

/** `got` is `{ detail?, error? }` for this run, or nothing while it is being asked for. */
function runSection(c, got, { columns, now }) {
  const [kind, name] = cardState(c);
  const where = [columns.find((x) => x.id === c.column)?.label, c.slices > 1 ? `slice ${c.slice}/${c.slices}` : null, c.round > 1 ? `round ${c.round}` : null].filter(Boolean).join(' · ');
  const none = `<ul class="lanes"><li class="arow idle-run">${esc(c.live?.text || 'No agent running')}</li></ul>`;
  const failed = got?.error ? `<p class="notice">Could not load this run: ${esc(got.error)}</p>` : '';
  let body = failed ? '' : '<p class="empty">Loading…</p>';
  if (got?.detail) body = got.detail.board?.agents?.length ? agentRows(got.detail, { columns, now, card: c }) : none;
  return `<section class="agent-run">
<div class="runh">${glyph(kind, name)}${c.issue ? `<span>#${esc(c.issue)}</span>` : ''}<h2><button type="button" class="hit" data-open="${esc(c.id)}" data-k="r-${esc(c.id)}">${esc(c.title)}</button></h2><span class="where">${esc(where)}</span></div>
${failed}${body}</section>`;
}

/** The Agents view. `runs` maps a run id to what its detail request gave; `now` is the server's clock in ms. */
export function renderAgents(board, { runs, now }) {
  const all = running(board);
  if (!all.length) return '<div class="none"><b>No agents working</b><p class="empty">Agents appear here while a run is in progress.</p></div>';
  const sum = (key) => all.reduce((n, c) => n + (c.live?.[key] || 0), 0);
  const stats = `<p class="stats"><span><b>${sum('running')}</b> working</span><span><b>${sum('stale')}</b> quiet for over 10 min</span><span><b>${all.length}</b> run${all.length === 1 ? '' : 's'} in progress</span></p>`;
  const sections = shownRuns(board).map((c) => runSection(c, runs.get(c.id), { columns: board.columns || [], now }));
  const hidden = all.length - MAX_RUNS;
  const more = hidden > 0 ? `<p class="older">${hidden} more running run${hidden === 1 ? '' : 's'} not shown</p>` : '';
  return `${stats}\n${sections.join('\n')}\n${more}`;
}
