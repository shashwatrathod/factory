// Helpers for the cost tests: temp repos, runs, events and transcripts. Not a test file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CREATED = '2026-12-01T10:00:00.000Z';
/** `at('10:00:05')` is an ISO instant on the fixture day. */
export const at = (hms, day = '2026-12-01') => `${day}T${hms.length === 8 ? `${hms}.000` : hms}Z`;

export function tmp(t, prefix = 'cost-') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A directory that passes loadConfig (no git needed) plus an empty Claude config dir. */
export function setup(t, yaml = '') {
  const root = tmp(t, 'cost-repo-');
  fs.mkdirSync(path.join(root, '.factory'), { recursive: true });
  fs.writeFileSync(path.join(root, '.factory', 'factory.yaml'), `execution: { mode: host }\n${yaml}`);
  return { root, claudeDir: tmp(t, 'cost-claude-') };
}

export const runPath = (root, id, ...rest) => path.join(root, '.factory', 'runs', id, ...rest);
export const costPath = (root, id, name) => runPath(root, id, 'cost', name);

export const ev = (ts, type, extra = {}, data = {}) => ({ ts, type, ...extra, data });
export const hook = (ts, type, session, extra = {}) => ev(ts, `hook.${type}`, extra, { session });

export function addRun(root, { id, created = CREATED, status = 'running', task = 'a task', events = [], stages = [], extra = {} }) {
  fs.mkdirSync(runPath(root, id), { recursive: true });
  fs.writeFileSync(runPath(root, id, 'run.json'), JSON.stringify({ id, task, status, created, stages, ...extra }, null, 2));
  fs.writeFileSync(runPath(root, id, 'events.jsonl'), '');
  appendEvents(root, id, [ev(created, 'run.created', {}, { task }), ...events]);
}

/** Changes fields of a stored run.json, for example `{ status: 'done' }`. */
export function patchRun(root, id, fields) {
  const file = runPath(root, id, 'run.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...fields }, null, 2));
}

export function appendEvents(root, id, events) {
  fs.appendFileSync(runPath(root, id, 'events.jsonl'), events.map((e) => JSON.stringify({ run: id, ...e }) + '\n').join(''));
}

/** One assistant transcript line. `tokens` is [input, output, cache_read, cache_write_5m, cache_write_1h]. */
export function msg(id, ts, model, [input = 0, output = 0, cr = 0, w5 = 0, w1 = 0] = [], opts = {}) {
  const usage = { input_tokens: input, output_tokens: output, cache_read_input_tokens: cr };
  if (opts.flatWrites !== undefined) usage.cache_creation_input_tokens = opts.flatWrites;
  else usage.cache_creation = { ephemeral_5m_input_tokens: w5, ephemeral_1h_input_tokens: w1 };
  if (opts.speed) usage.speed = opts.speed;
  return { type: 'assistant', timestamp: ts, message: { id, model, usage, content: [{ type: 'text', text: 'secret text' }] }, ...(opts.top || {}) };
}

export const toText = (lines) => lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l)) + '\n').join('');

/** Writes a transcript under `<claudeDir>/projects/<rel>`. */
export function transcript(claudeDir, rel, lines) {
  const file = path.join(claudeDir, 'projects', rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, toText(lines));
  return file;
}

const S = 'claude-sonnet-5-5';
const H = 'claude-haiku-5-5';
const O = 'claude-opus-5-5';

/** fx-basic from the spec: one run, session S1, a triage and a spec subagent. */
export function fxBasic(t, { id = 'run-basic', yaml = '' } = {}) {
  const { root, claudeDir } = setup(t, yaml);
  addRun(root, {
    id,
    events: [
      ev(at('10:00:05'), 'stage.start', { stage: 'triage' }),
      hook(at('10:00:10'), 'SubagentStart', 'S1', { agent: 'factory:factory-triager', agent_id: 'aTri' }),
      hook(at('10:00:40'), 'SubagentStop', 'S1', { agent_id: 'aTri' }),
      ev(at('10:00:50'), 'stage.end', { stage: 'triage' }),
      ev(at('10:01:00'), 'stage.start', { stage: 'spec' }),
      hook(at('10:01:10'), 'SubagentStart', 'S1', { agent: 'factory:factory-specifier', agent_id: 'aSpec' }),
      hook(at('10:02:00'), 'Stop', 'S1'),
    ],
  });
  const main = transcript(claudeDir, '-proj/S1.jsonl', [
    msg('msg_main_1', at('09:59:00'), S, [9999, 9999]),
    { type: 'user', timestamp: at('10:00:01'), message: { role: 'user', content: 'hello' } },
    msg('msg_main_2', at('10:00:03'), S, [1000, 100]),
    msg('msg_main_3', at('10:00:45'), S, [1000, 200, 10000, 0, 4000]),
    msg('msg_main_4', at('10:00:55'), S, [500, 50]),
    '{"type":"assistant","message":',
    msg('msg_main_5', at('10:01:30'), S, [2000, 300, 0, 1000, 0]),
    msg('msg_main_6', at('10:03:00'), S, [8888, 8888]),
  ]);
  const tri = transcript(claudeDir, '-proj/S1/subagents/agent-aTri.jsonl', [
    msg('msg_tri_1', at('10:00:20'), H, [3000, 10, 20000]),
    msg('msg_tri_1', at('10:00:30'), H, [3000, 120, 20000]),
  ]);
  const spec = transcript(claudeDir, '-proj/S1/subagents/agent-aSpec.jsonl', [
    msg('msg_spec_1', at('10:01:40'), O, [100, 400, 5000], { flatWrites: 2000 }),
  ]);
  const other = transcript(claudeDir, '-proj/S1/subagents/agent-aOther.jsonl', [msg('msg_other_1', at('10:01:41'), S, [7777, 7777])]);
  return { root, claudeDir, id, main, tri, spec, other };
}

export function fxUnknownModel(t, id = 'run-unknown') {
  const { root, claudeDir } = setup(t);
  addRun(root, { id, events: [hook(at('10:05:00'), 'Stop', 'SU')] });
  transcript(claudeDir, '-proj/SU.jsonl', [
    msg('msg_future', at('10:00:10'), 'claude-future-9', [1000, 100]),
    msg('msg_sonnet', at('10:00:20'), S, [1000, 100]),
  ]);
  return { root, claudeDir, id };
}

/** Two runs that share session S9. */
export function fxSharedSession(t) {
  const { root, claudeDir } = setup(t);
  addRun(root, { id: 'old', created: at('09:00:00'), events: [hook(at('09:30:00'), 'Stop', 'S9')] });
  addRun(root, { id: 'new', created: at('10:00:00'), events: [hook(at('10:30:00'), 'Stop', 'S9')] });
  transcript(claudeDir, '-proj/S9.jsonl', [
    msg('msg_0910', at('09:10:00'), S, [1000, 100]),
    msg('msg_0940', at('09:40:00'), S, [2000, 200]),
    msg('msg_1010', at('10:10:00'), S, [3000, 300]),
  ]);
  return { root, claudeDir };
}

/** An Antigravity-like run: a session id and no transcript anywhere. */
export function fxNoTranscripts(t, id = 'run-agy') {
  const { root, claudeDir } = setup(t);
  addRun(root, { id, events: [hook(at('10:01:00'), 'PreToolUse', 'agy-conv-1')] });
  return { root, claudeDir, id };
}

/** Session S2 has no main file, agent aHere has a file, agent bGone has none. */
export function fxPartial(t, id = 'run-partial') {
  const { root, claudeDir } = setup(t);
  addRun(root, {
    id,
    events: [
      hook(at('10:00:10'), 'SubagentStart', 'S2', { agent: 'factory:factory-triager', agent_id: 'aHere' }),
      hook(at('10:00:20'), 'SubagentStart', 'S2', { agent: 'factory:factory-specifier', agent_id: 'bGone' }),
      hook(at('10:01:00'), 'Stop', 'S2'),
    ],
  });
  transcript(claudeDir, '-proj/S2/subagents/agent-aHere.jsonl', [msg('msg_here', at('10:00:30'), S, [1000, 100])]);
  return { root, claudeDir, id };
}

/** An opus-5-5 fast message and a long-prompt haiku message. */
export function fxFastLong(t, id = 'run-fast') {
  const { root, claudeDir } = setup(t);
  addRun(root, { id, events: [hook(at('10:05:00'), 'Stop', 'SF')] });
  transcript(claudeDir, '-proj/SF.jsonl', [
    msg('msg_fast', at('10:00:10'), O, [1000, 500, 2000, 4000, 8000], { speed: 'fast' }),
    msg('msg_long', at('10:00:20'), H, [60000, 1000, 50000]),
  ]);
  return { root, claudeDir, id };
}
