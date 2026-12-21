// The only place a Claude Code transcript is read by the HTTP process, and only for one agent, on a click.
// The path is never built from the URL: it is looked up in the run's cost/state.json (`files`, version 1), its realpath must
// lie under `<claudeDir>/projects`, there is no directory scan, and reads are bounded to the first 64 KB and the last 256 KB.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { costDir } from './cost.mjs';

const HEAD = 64 * 1024;
const TAIL = 256 * 1024;
export const CAP = 16000;
const ITEMS = 200;
const LIST = 500;
const FIELD = 300;
const EDIT = ['Edit', 'Write', 'NotebookEdit'];

const cut = (s) => (s.length > CAP ? { text: s.slice(0, CAP), truncated: true } : { text: s, truncated: false });
const parse = (line) => { try { const o = JSON.parse(line); return o && typeof o === 'object' ? o : null; } catch { return null; } };
const blocks = (m) => (Array.isArray(m?.content) ? m.content : typeof m?.content === 'string' ? [{ type: 'text', text: m.content }] : []);
const textOf = (m) => blocks(m).filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
const targetOf = (i) => String(i?.file_path ?? i?.notebook_path ?? i?.pattern ?? i?.command ?? i?.url ?? i?.path ?? i?.description ?? '').slice(0, FIELD);

/** `len` bytes from `pos`, fewer at the end of the file. */
function slice(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let got = 0;
  while (got < len) {
    const n = fs.readSync(fd, buf, got, len - got, pos + got);
    if (!n) break;
    got += n;
  }
  return buf.subarray(0, got);
}

/** The text of a user line that was cut off by the end of the head window: what a JSON string holds up to the cut. */
function salvage(line) {
  const m = /"content":\s*(?:\[\s*\{[^{}]*?"text":\s*)?"/.exec(line);
  if (!m) return null;
  const s = line.slice(m.index + m[0].length);
  let [i, end] = [0, s.length];
  while (i < s.length) {
    if (s[i] === '"') { end = i; break; }
    if (s[i] === '\\') {
      const n = s[i + 1] === 'u' ? 6 : 2;
      if (i + n > s.length) { end = i; break; }
      i += n;
    } else i++;
  }
  try { return JSON.parse(`"${s.slice(0, end)}"`); } catch { return null; }
}

/** The first user message in the head window. A first line longer than the window gives its start, marked truncated. */
function askedFrom(buf, whole) {
  const lines = buf.toString('utf8').split('\n');
  const partial = whole ? null : lines.pop();
  for (const l of lines) {
    const o = parse(l);
    const text = o?.type === 'user' ? textOf(o.message) : '';
    if (text) return cut(text);
  }
  const text = partial && partial.includes('"type":"user"') ? salvage(partial) : null;
  return text ? { text: text.slice(0, CAP), truncated: true } : null;
}

/** Tool uses (each once), files touched and the last assistant text in the tail window. */
function tailFrom(buf, skipFirst) {
  const lines = buf.toString('utf8').split('\n');
  if (skipFirst) lines.shift(); // the window starts inside a line
  const [uses, seen, edited, read] = [[], new Set(), new Set(), new Set()];
  let report = null;
  for (const l of lines) {
    const o = parse(l);
    if (o?.type !== 'assistant') continue;
    const said = textOf(o.message);
    if (said) report = said;
    for (const b of blocks(o.message)) {
      if (b?.type !== 'tool_use' || typeof b.name !== 'string' || seen.has(b.id)) continue;
      seen.add(b.id);
      uses.push({ ts: o.timestamp ?? null, tool: b.name.slice(0, FIELD), target: targetOf(b.input) });
      const file = String(b.input?.file_path ?? b.input?.notebook_path ?? '').slice(0, FIELD);
      if (file && EDIT.includes(b.name)) edited.add(file);
      else if (file && b.name === 'Read') read.add(file);
    }
  }
  return { report: report === null ? null : cut(report), did: { total: uses.length, items: uses.slice(-ITEMS) }, files: { edited: [...edited].slice(0, LIST), read: [...read].slice(0, LIST) } };
}

const none = (reason) => ({ asked: null, report: null, did: { total: 0, items: [] }, files: { edited: [], read: [] }, unavailable: [reason] });

/** The transcript path listed for this agent in cost/state.json, or the reason there is none. */
function locate(root, runId, agentId, claudeDir) {
  const dir = costDir(root, runId);
  if (!fs.existsSync(dir)) return { reason: 'no cost data' };
  let st;
  try {
    st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  } catch (e) {
    return { reason: e.code === 'ENOENT' ? 'no cost data' : 'cost state not readable' };
  }
  if (st?.version !== 1 || !st.files || typeof st.files !== 'object' || Array.isArray(st.files)) return { reason: 'cost state not readable' };
  const hit = Object.entries(st.files).find(([, e]) => e?.kind === 'agent' && e.agent_id === agentId);
  if (!hit || !path.isAbsolute(hit[0])) return { reason: 'transcript not found' };
  let real;
  try { real = fs.realpathSync(hit[0]); } catch { return { reason: 'transcript not found' }; }
  let projects;
  try { projects = fs.realpathSync(path.join(claudeDir, 'projects')); } catch { return { reason: 'transcript outside projects directory' }; }
  if (!real.startsWith(projects + path.sep)) return { reason: 'transcript outside projects directory' };
  return { file: real };
}

/**
 * What one agent was asked, did and reported, from its transcript. Never throws: a transcript that cannot be used
 * gives empty fields and one `unavailable` reason.
 */
export function readAgentTranscript(root, runId, agentId, claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) {
  const found = locate(root, runId, agentId, claudeDir);
  if (!found.file) return none(found.reason);
  let fd;
  try {
    fd = fs.openSync(found.file, 'r');
    const size = fs.fstatSync(fd).size;
    if (!fs.fstatSync(fd).isFile()) return none('transcript not found');
    const head = slice(fd, 0, Math.min(size, HEAD));
    const start = Math.max(0, size - TAIL);
    const tail = tailFrom(slice(fd, start, size - start), start > 0);
    return { asked: askedFrom(head, size <= HEAD), report: tail.report, did: tail.did, files: tail.files, unavailable: [] };
  } catch {
    return none('transcript not found');
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
