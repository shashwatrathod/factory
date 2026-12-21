import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../lib/dashboard.mjs';
import { refreshCost, readRecords } from '../lib/cost.mjs';
import { loadConfig } from '../lib/config.mjs';
import { addProject } from '../lib/projects.mjs';
import { addRun, at, costPath, ev, hook, msg, runPath, setup, tmp, transcript } from './cost-fixtures.mjs';

const TOKEN = 'tok';
const HAIKU = 'claude-haiku-5-5';
const NOW = new Date('2026-12-01T10:30:00.000Z');

async function boot(t, root, opts = {}) {
  const { server } = createServer(root, TOKEN, { now: () => NOW, ...opts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

/** A raw request: the path is sent as written (fetch would resolve `%2e%2e` as a dot segment). */
const get = (base, p, token = TOKEN) => new Promise((resolve, reject) => {
  const { port } = new URL(base);
  const req = http.request({ hostname: '127.0.0.1', port, path: p, headers: token ? { 'x-factory-token': token } : {} }, (res) => {
    let text = '';
    res.on('data', (c) => { text += c; });
    res.on('end', () => resolve({ status: res.statusCode, text, body: JSON.parse(text) }));
  });
  req.on('error', reject);
  req.end();
});

function useEnv(t, name, value) {
  const saved = process.env[name];
  process.env[name] = value;
  t.after(() => { if (saved === undefined) delete process.env[name]; else process.env[name] = saved; });
}

// ---- transcript lines -------------------------------------------------------------------------------------
const user = (ts, content) => ({ type: 'user', timestamp: ts, message: { role: 'user', content } });
const text = (s) => ({ type: 'text', text: s });
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const asst = (id, ts, content, tokens = [100, 10, 1000]) => {
  const m = msg(id, ts, HAIKU, tokens);
  return { ...m, message: { ...m.message, content } };
};

/**
 * A run with one subagent per entry of `agents` (`{ id, desc, lines }`, lines optional), all in session S1 and the triage
 * stage. Transcripts are written under the Claude dir and, unless `cost` is false, `refreshCost` builds the real state.json.
 */
function world(t, agents, { id = 'run-x', cost = true } = {}) {
  const { root, claudeDir } = setup(t);
  useEnv(t, 'CLAUDE_CONFIG_DIR', claudeDir);
  const events = [ev(at('10:00:05'), 'stage.start', { stage: 'triage' })];
  agents.forEach((a, i) => {
    const s = 10 + i * 10;
    if (a.desc) events.push(ev(at(`10:00:${s}`), 'hook.PreToolUse', {}, { session: 'S1', tool: 'Agent', description: a.desc }));
    events.push(hook(at(`10:00:${s + 1}`), 'SubagentStart', 'S1', { agent: 'factory:factory-triager', agent_id: a.id }));
    events.push(hook(at(`10:00:${s + 8}`), 'SubagentStop', 'S1', { agent_id: a.id }));
  });
  events.push(ev(at('10:05:00'), 'stage.end', { stage: 'triage' }));
  addRun(root, { id, status: 'running', events });
  const files = {};
  for (const a of agents) if (a.lines) files[a.id] = transcript(claudeDir, `-proj/S1/subagents/agent-${a.id}.jsonl`, a.lines);
  if (cost) refreshCost(root, id, { claudeDir });
  return { root, claudeDir, id, files };
}

const writeState = (root, id, state) => {
  fs.mkdirSync(costPath(root, id, ''), { recursive: true });
  fs.writeFileSync(costPath(root, id, 'state.json'), typeof state === 'string' ? state : JSON.stringify(state));
};
const entry = (agent_id) => ({ kind: 'agent', session: 'S1', agent_id, offset: 0, size: 0, head: '', malformed: 0 });

const KEYS = ['agent', 'agent_id', 'asked', 'by_model', 'did', 'ended', 'estimate', 'files', 'model_configured', 'model_seen', 'ms', 'report', 'stage', 'started', 'state', 'tokens', 'unavailable', 'usd'];

const PROMPT = 'Triage this task: add a Summary section.';
const REPORT = '## Summary\n- Routed to spec; 3 files expected';
const toolLines = () => [
  user(at('10:00:12'), PROMPT),
  asst('m1', at('10:00:13'), [text('Looking around'), use('t1', 'Read', { file_path: '/r/a.mjs' }), use('t2', 'Grep', { pattern: 'refreshCost', path: 'lib' })], [100, 10, 1000]),
  user(at('10:00:14'), [{ type: 'tool_result', tool_use_id: 't1', content: 'file text' }]),
  asst('m2', at('10:00:15'), [use('t3', 'Edit', { file_path: '/r/b.mjs', old_string: 'a', new_string: 'b' }), use('t4', 'Write', { file_path: '/r/c.md', content: 'x' })], [200, 20, 2000]),
  asst('m2', at('10:00:15'), [use('t3', 'Edit', { file_path: '/r/b.mjs', old_string: 'a', new_string: 'b' })], [200, 20, 2000]),
  asst('m3', at('10:00:16'), [use('t5', 'NotebookEdit', { notebook_path: '/r/n.ipynb' }), use('t6', 'Read', { file_path: '/r/a.mjs' })], [300, 30, 3000]),
  asst('m4', at('10:00:17'), [text(REPORT)], [400, 40, 4000]),
];

test('board B-30 agent endpoint content', async (t) => {
  const big = 'x'.repeat(20000);
  const w = world(t, [
    { id: 'aTri', desc: 'Triage the task', lines: toolLines() },
    { id: 'aBig', desc: 'Big one', lines: [user(at('10:00:22'), big), asst('b1', at('10:00:23'), [text(big)])] },
  ]);
  const base = await boot(t, w.root);
  const res = await get(base, `/api/runs/${w.id}/agents/aTri`);
  assert.equal(res.status, 200, res.text);
  const d = res.body;
  assert.deepEqual(Object.keys(d).sort(), KEYS);
  assert.deepEqual([d.agent_id, d.agent, d.stage, d.state, d.estimate, d.unavailable], ['aTri', 'factory:factory-triager', 'triage', 'done', true, []]);
  assert.equal(d.model_configured, loadConfig(w.root).models.fast);
  assert.equal(d.model_seen, HAIKU);
  assert.ok(d.started && d.ended && d.ms > 0);
  assert.deepEqual(d.asked, { text: PROMPT, truncated: false, source: 'transcript' });
  assert.deepEqual(d.report, { text: REPORT, truncated: false, source: 'transcript' });
  assert.equal(d.did.total, 6, 'a repeated message line does not count a tool use twice');
  assert.deepEqual(d.did.items.map((i) => [i.tool, i.target]), [['Read', '/r/a.mjs'], ['Grep', 'refreshCost'], ['Edit', '/r/b.mjs'], ['Write', '/r/c.md'], ['NotebookEdit', '/r/n.ipynb'], ['Read', '/r/a.mjs']]);
  assert.deepEqual(Object.keys(d.did.items[0]).sort(), ['target', 'tool', 'ts']);
  assert.equal(d.did.items[0].ts, at('10:00:13'));
  assert.deepEqual(d.files, { edited: ['/r/b.mjs', '/r/c.md', '/r/n.ipynb'], read: ['/r/a.mjs'] });

  const mine = readRecords(w.root, w.id).filter((r) => r.agent_id === 'aTri');
  assert.equal(mine.length, 4);
  assert.deepEqual(d.tokens, { input: 1000, output: 100, cache_read: 10000, cache_write_5m: 0, cache_write_1h: 0 });
  const usd = Math.round(mine.reduce((s, r) => s + r.usd, 0) * 1e6) / 1e6;
  assert.ok(usd > 0);
  assert.equal(d.usd, usd);
  assert.deepEqual(d.by_model, { [HAIKU]: { messages: 4, usd } });

  // Every text field is cut to 16,000 characters.
  const cut = (await get(base, `/api/runs/${w.id}/agents/aBig`)).body;
  assert.equal(cut.asked.text.length, 16000);
  assert.equal(cut.asked.truncated, true);
  assert.equal(cut.report.text.length, 16000);
  assert.equal(cut.report.truncated, true);

  // Central mode serves the same body under /api/p/<id>, from that project's own state.json.
  const home = tmp(t, 'home-');
  useEnv(t, 'FACTORY_HOME', home);
  const { project } = addProject(w.root);
  const central = await boot(t, null, { central: true });
  const via = await get(central, `/api/p/${project.id}/runs/${w.id}/agents/aTri`);
  assert.deepEqual([via.status, via.body], [200, d]);
  assert.equal((await get(central, `/api/runs/${w.id}/agents/aTri`)).status, 404);
  assert.equal((await get(base, `/api/runs/${w.id}/agents/aTri`, null)).status, 401);
});

test('board B-31 bad or unknown agent id is 404', async (t) => {
  const w = world(t, [{ id: 'aTri', desc: 'd', lines: toolLines() }]);
  const base = await boot(t, w.root);
  const seen = [];
  for (const name of ['readFileSync', 'openSync', 'readdirSync', 'statSync', 'existsSync', 'realpathSync', 'readSync']) {
    const real = fs[name];
    t.mock.method(fs, name, function (...args) { if (typeof args[0] === 'string') seen.push(args[0]); return real.apply(this, args); });
  }
  for (const bad of ['a%2Fb', '..%2Fx', '.hidden', 'a%20b', '', '%2e%2e%2fx', 'a%00b', '%252e%252e']) {
    seen.length = 0;
    const res = await get(base, `/api/runs/${w.id}/agents/${bad}`);
    assert.deepEqual([res.status, res.body], [404, { error: 'not found' }], bad);
    assert.deepEqual(seen.filter((p) => p.startsWith(w.root) || p.startsWith(w.claudeDir)), [], `${bad}: nothing under the project or the Claude dir is read`);
  }
  // A valid id that the run never mentions is 404 too, and no transcript is read for it.
  seen.length = 0;
  const unseen = await get(base, `/api/runs/${w.id}/agents/aNever`);
  assert.deepEqual([unseen.status, unseen.body], [404, { error: 'not found' }]);
  assert.deepEqual(seen.filter((p) => p.startsWith(w.claudeDir)), []);
  // Unknown runs keep the existing 500.
  const gone = await get(base, '/api/runs/nope/agents/aTri');
  assert.deepEqual([gone.status, gone.body], [500, { error: 'run not found: nope' }]);
  assert.equal((await get(base, `/api/runs/${w.id}/agents/aTri`)).status, 200);
});

test('board B-32 transcript confinement and reasons', async (t) => {
  const SENTINEL = 'SENTINEL-SECRET-TEXT';
  const { root, claudeDir } = setup(t);
  useEnv(t, 'CLAUDE_CONFIG_DIR', claudeDir);
  const outside = tmp(t, 'outside-');
  const secret = path.join(outside, 'secret.jsonl');
  fs.writeFileSync(secret, `${JSON.stringify(user(at('10:00:12'), SENTINEL))}\n${JSON.stringify(asst('s1', at('10:00:13'), [text(SENTINEL)]))}\n`);
  fs.mkdirSync(path.join(claudeDir, 'projects', '-p'), { recursive: true });
  const link = path.join(claudeDir, 'projects', '-p', 'link.jsonl');
  fs.symlinkSync(secret, link);
  const dotted = `${claudeDir}/projects/../../${path.basename(outside)}/secret.jsonl`; // not normalised: the `..` stays in the path
  const listed = path.join(claudeDir, 'projects', '-p', 'unlisted.jsonl');
  fs.writeFileSync(listed, `${JSON.stringify(user(at('10:00:12'), SENTINEL))}\n`);
  const gone = path.join(claudeDir, 'projects', '-p', 'deleted.jsonl');

  const mk = (id, desc = 'Do the thing') => {
    const events = [ev(at('10:00:05'), 'stage.start', { stage: 'triage' })];
    if (desc) events.push(ev(at('10:00:09'), 'hook.PreToolUse', {}, { session: 'S1', tool: 'Agent', description: desc }));
    events.push(hook(at('10:00:11'), 'SubagentStart', 'S1', { agent: 'factory:factory-triager', agent_id: 'aX' }));
    addRun(root, { id, events });
  };
  const cases = {
    symlink: [(id) => writeState(root, id, { version: 1, files: { [link]: entry('aX') } }), 'transcript outside projects directory'],
    dotdot: [(id) => writeState(root, id, { version: 1, files: { [dotted]: entry('aX') } }), 'transcript outside projects directory'],
    deleted: [(id) => writeState(root, id, { version: 1, files: { [gone]: entry('aX') } }), 'transcript not found'],
    version2: [(id) => writeState(root, id, { version: 2, files: { [listed]: entry('aX') } }), 'cost state not readable'],
    corrupt: [(id) => writeState(root, id, '{ not json'), 'cost state not readable'],
    nocost: [() => {}, 'no cost data'],
    unlisted: [(id) => writeState(root, id, { version: 1, files: { [link]: entry('aOther') } }), 'transcript not found'],
  };
  const base = await boot(t, root);
  const opened = [];
  for (const name of ['readFileSync', 'openSync']) {
    const real = fs[name];
    t.mock.method(fs, name, function (...args) { if (typeof args[0] === 'string') opened.push(args[0]); return real.apply(this, args); });
  }
  for (const [name, [prepare, reason]] of Object.entries(cases)) {
    mk(`r-${name}`);
    prepare(`r-${name}`);
    const res = await get(base, `/api/runs/r-${name}/agents/aX`);
    assert.equal(res.status, 200, `${name}: ${res.text}`);
    assert.deepEqual(res.body.report, { text: null, source: null }, name);
    assert.deepEqual(res.body.unavailable, [reason], name);
    assert.deepEqual(res.body.asked, { text: 'Do the thing', truncated: false, source: 'description' }, name);
    assert.ok(!res.text.includes(SENTINEL), `${name}: the sentinel never appears`);
    assert.equal(res.body.did.total, 0, name);
  }
  assert.ok(!opened.includes(secret) && !opened.includes(listed), 'neither the outside file nor an unlisted transcript was opened');
  // Without a description there is nothing to fall back on.
  mk('r-bare', null);
  const bare = (await get(base, '/api/runs/r-bare/agents/aX')).body;
  assert.deepEqual(bare.asked, { text: null, source: null });
  assert.deepEqual(bare.unavailable, ['no cost data']);
  assert.equal(bare.usd, null);
  assert.equal(bare.tokens, null);
});

test('board B-33 bounded reads and a cut line is dropped', async (t) => {
  const prompt = 'P'.repeat(100 * 1024);
  const filler = (i) => JSON.stringify(asst(`f${i}`, at('10:00:14'), [use(`u${i}`, 'Read', { file_path: `/r/file-${i}.mjs` })], [1, 1, 1]));
  const last = asst('last', at('10:00:59'), [text(`## Summary\n- ${'L'.repeat(90 * 1024)}`)], [1, 1, 1]);
  const w = world(t, [{ id: 'aBig', desc: 'Big', lines: [] }], { cost: false });
  const file = path.join(w.claudeDir, 'projects', '-proj', 'S1', 'subagents', 'agent-aBig.jsonl');
  const head = `${JSON.stringify(user(at('10:00:12'), prompt))}\n`;
  const parts = [head];
  let size = head.length;
  for (let i = 0; size < 5 * 1024 * 1024; i++) { const l = `${filler(i)}\n`; parts.push(l); size += l.length; }
  parts.push(`${JSON.stringify(last)}\n`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, parts.join(''));
  assert.ok(fs.statSync(file).size > 5 * 1024 * 1024);
  writeState(w.root, w.id, { version: 1, files: { [file]: entry('aBig') } });

  const base = await boot(t, w.root);
  const lengths = [];
  const real = fs.readSync;
  t.mock.method(fs, 'readSync', function (fd, buf, offset, length, ...rest) { lengths.push(length); return real.call(this, fd, buf, offset, length, ...rest); });
  const whole = fs.readFileSync;
  const wholes = [];
  t.mock.method(fs, 'readFileSync', function (p, ...rest) { wholes.push(String(p)); return whole.call(this, p, ...rest); });

  const res = await get(base, `/api/runs/${w.id}/agents/aBig`);
  assert.equal(res.status, 200, res.text.slice(0, 200));
  assert.ok(!wholes.includes(file), 'the transcript is never read whole');
  const total = lengths.reduce((s, n) => s + n, 0);
  assert.ok(lengths.length >= 2 && total <= 64 * 1024 + 256 * 1024, `read ${total} bytes`);
  assert.ok(Math.max(...lengths) <= 256 * 1024);
  const d = res.body;
  assert.equal(d.asked.truncated, true);
  assert.equal(d.asked.source, 'transcript');
  assert.equal(d.asked.text.length, 16000);
  assert.ok(d.asked.text.startsWith('PPPP'));
  assert.equal(d.report.source, 'transcript');
  assert.equal(d.report.truncated, true);
  assert.ok(d.report.text.startsWith('## Summary\n- LLLL'));
  assert.deepEqual(d.unavailable, [], 'the partial first line of the tail is not an error');
  assert.equal(d.did.items.length, 200);
  assert.ok(d.did.total > 200 && d.did.total < 5000, `total ${d.did.total}`);
  assert.equal(d.did.items.at(-1).target, `/r/file-${parts.length - 3}.mjs`);
  assert.ok(Buffer.byteLength(res.text) < 1024 * 1024);
});
