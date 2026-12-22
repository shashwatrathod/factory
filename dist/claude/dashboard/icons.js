// State glyphs as inline SVG strings. State is carried by shape; board.css colours each class and only repeats it.
// Plain browser JavaScript, no dependencies. Callers pass fixed names only, so nothing here needs escaping.

const RING = '<circle cx="7" cy="7" r="5.6" fill="none" stroke="currentColor" stroke-width="1.5"/>';
const line = (d, width = '1.4') => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round"/>`;

/** A pie slice of the inner ring: how far along the pipeline the run is. Filled while working, else an outline. */
function wedge(frac, cls, paint = 'fill="currentColor"') {
  const f = Math.min(0.95, Math.max(0.1, Number(frac) || 0.5));
  const a = f * 2 * Math.PI;
  const [x, y] = [7 + 3.2 * Math.sin(a), 7 - 3.2 * Math.cos(a)].map((n) => n.toFixed(2));
  return `<path class="${cls}" d="M7 7V3.8A3.2 3.2 0 ${f > 0.5 ? 1 : 0} 1 ${x} ${y}Z" ${paint}/>`;
}

const SHAPES = {
  need: () => `${RING}<circle cx="7" cy="7" r="2.6" fill="currentColor"/>`,
  pr: () => `${RING}${line('M5 4.6v4.8M9 9.4V6.8L7.4 5.2', '1.3')}`,
  blocked: () => `${RING}${line('M4.4 7h5.2', '1.6')}`,
  rejected: () => `${RING}${line('M5 5l4 4M9 5l-4 4')}`,
  running: (frac) => `${RING}${wedge(frac, 'beat')}`,
  quiet: () => `<circle cx="7" cy="7" r="5.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 2.4"/>${line('M7 4.4v3M7 9.4v.1')}`,
  idle: (frac) => `${RING}${wedge(frac, 'still', 'fill="none" stroke="currentColor"')}`,
  done: () => '<circle class="disc" cx="7" cy="7" r="6.2"/><path class="tick" d="M4.4 7.2l1.8 1.8 3.5-3.8" fill="none" stroke-width="1.5"/>',
  ok: () => line('M3.6 7.3l2.3 2.3 4.6-5', '1.5'),
  wait: () => '<circle cx="7" cy="7" r="4.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="1.6 1.9"/>',
  skip: () => line('M4 7h6'),
};

/** For a waiting run with nothing to approve: it was sent back with questions, or is approved and not yet resumed. */
export const ASK = 'Answer the questions or resume in Claude Code';

/** What a card needs from the operator. The board sends no `needs` for a waiting run without a pending gate. */
export const needsOf = (c) => c.needs || (c.state === 'waiting' ? { kind: 'answer' } : null);

/** A card's state as `[glyph kind, accessible name, one line of text]`; the text is not escaped. */
export function cardState(c) {
  const text = c.live?.text;
  if (c.state === 'done') return ['done', 'Done', ''];
  if (c.state === 'waiting') return ['need', 'Needs you', text || (c.needs?.gate ? `Approve the ${c.needs.gate}` : ASK)];
  if (c.state === 'pr') return ['pr', 'Needs your review', text || 'Review the pull request'];
  if (c.state === 'blocked' || c.state === 'failed') return ['blocked', 'Stopped', text || (c.needs?.reason ? `Stopped: ${c.needs.reason}` : 'Stopped')];
  if (c.live?.running > 0) return ['running', 'Running', text || 'Running'];
  if (c.live?.stale > 0) return ['quiet', 'No signal', text || 'No signal'];
  return ['idle', 'No agent running', text || 'No agent running'];
}

/** `label` is the accessible name; without one the glyph is decoration and its parent carries the name. */
export function glyph(kind, label = '', frac) {
  const name = label ? `role="img" aria-label="${label}"><title>${label}</title>` : 'aria-hidden="true">';
  return `<svg class="g g-${kind}" width="14" height="14" viewBox="0 0 14 14" ${name}${SHAPES[kind](frac)}</svg>`;
}
