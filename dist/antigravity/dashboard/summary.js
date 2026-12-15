// The Summary contract: every artifact starts with a short bullet list the board shows as a status line.
// Pure functions, no dependencies. They never throw and return text, not HTML: the renderer escapes it.

const HEAD = /^#{2,3}[ \t]+summary[ \t]*$/i;
const ANY_HEAD = /^#{1,6}(?:[ \t]|$)/;
const OTHER_HEAD = /^#{2,3}(?:[ \t]|$)/;
const WINDOW = 8192;
const MAX_BULLETS = 5;
const MAX_TEXT = 140;

/** The first 1 to 5 bullets of the `## Summary` section, or null when the text does not follow the grammar. */
export function parseSummary(text) {
  if (typeof text !== 'string' || !text) return null;
  const lines = text.split(/\r?\n/);
  let offset = 0;
  let at = -1;
  for (let i = 0; i < lines.length; i++) {
    if (offset >= WINDOW) return null;
    if (HEAD.test(lines[i])) { at = i; break; }
    if (OTHER_HEAD.test(lines[i])) return null;
    offset += lines[i].length + 1;
  }
  if (at < 0) return null;
  const bullets = [];
  let cur = null;
  for (const line of lines.slice(at + 1)) {
    const bullet = /^[-*] (.+)/.exec(line);
    if (ANY_HEAD.test(line)) break;
    if (bullet) {
      if (cur !== null) bullets.push(cur);
      cur = bullet[1].trim();
    } else if (/^ {2,}\S|^\t\S/.test(line) && cur !== null) {
      cur += ` ${line.trim()}`;
    } else if (line.trim() !== '') break;
  }
  if (cur !== null) bullets.push(cur);
  const found = bullets.filter(Boolean).slice(0, MAX_BULLETS);
  return found.length ? found : null;
}

/** The card text: the first bullet as plain text, at most 140 characters. */
export function statusText(bullets) {
  const first = Array.isArray(bullets) ? bullets[0] : bullets;
  if (typeof first !== 'string') return null;
  let s = first
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*(?=\S)([^*]*?\S)\*\*/g, '$1')
    .replace(/\*(?=\S)([^*]*?\S)\*/g, '$1')
    .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return null;
  if (s.length > MAX_TEXT) {
    s = s.slice(0, MAX_TEXT - 1);
    if (/[\uD800-\uDBFF]$/.test(s)) s = s.slice(0, -1);
    s += '…';
  }
  return s;
}

/** The `summary` array of a triage.json object: 1 to 5 non-empty strings. */
export function summaryFromTriage(triage) {
  const list = triage && Array.isArray(triage.summary) ? triage.summary : null;
  if (!list) return null;
  const found = list.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim()).slice(0, MAX_BULLETS);
  return found.length ? found : null;
}

/** The leading `- ` lines of a verdict's findings text. */
export function summaryFromFindings(findings) {
  if (typeof findings !== 'string') return null;
  const found = [];
  for (const line of findings.replace(/^\s+/, '').split(/\r?\n/)) {
    const m = /^- (.+)/.exec(line);
    if (!m || !m[1].trim()) break;
    found.push(m[1].trim());
  }
  return found.length ? found.slice(0, MAX_BULLETS) : null;
}
