import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { costDir, readSummary, readRecords, refreshCost, LOCK_STALE_MS } from '../lib/cost.mjs';
import { FactoryError } from '../lib/util.mjs';
import { CREATED, at, setup, addRun, appendEvents, hook, ev, msg, toText, transcript, costPath, runPath, fxBasic, fxUnknownModel, fxSharedSession, fxNoTranscripts, fxPartial } from './cost-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = 'claude-sonnet-5-5';
const refresh = (fx, opts = {}) => refreshCost(fx.root, fx.id, { claudeDir: fx.claudeDir, ...opts });
const records = (fx) => readRecords(fx.root, fx.id);
const byId = (fx) => Object.fromEntries(records(fx).map((r) => [r.id, r]));
const cost = (fx, name) => costPath(fx.root, fx.id, name);
const read = (file) => fs.readFileSync(file, 'utf8');
const state = (fx) => JSON.parse(read(cost(fx, 'state.json')));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 2e-6, `${msg || ''} ${a} vs ${b}`);
const snap = (fx) => Object.fromEntries(['records.jsonl', 'summary.json', 'state.json'].map((n) => [n, [read(cost(fx, n)), fs.statSync(cost(fx, n)).mtimeMs]]));
const withoutGenerated = (s) => ({ ...s, generated: undefined });

/** A run with one session S1 and a stream of generated assistant lines inside its window. */
function bulk(t, n, id = 'run-bulk') {
  const { root, claudeDir } = setup(t);
  addRun(root, { id, events: [hook(at('11:00:00'), 'Stop', 'S1')] });
  const line = (i) => msg(`m${i}`, new Date(Date.parse(CREATED) + 1000 + i).toISOString(), S, [100 + (i % 7), 10 + (i % 5), 1000]);
  const file = transcript(claudeDir, '-proj/S1.jsonl', Array.from({ length: n }, (_, i) => line(i)));
  return { root, claudeDir, id, file, line };
}

test('B-10 fx-basic gives one record per unique message id', (t) => {
  const fx = fxBasic(t);
  const res = refresh(fx);
  assert.equal(res.status, 'updated');
  assert.equal(res.messages, 6);
  assert.equal(res.coverage, 'full');
  assert.equal(res.run, fx.id);
  const recs = byId(fx);
  assert.deepEqual(Object.keys(recs).sort(), ['msg_main_2', 'msg_main_3', 'msg_main_4', 'msg_main_5', 'msg_spec_1', 'msg_tri_1']);
  const want = {
    msg_main_2: ['unattributed', 'orchestrator', S, 0.003],
    msg_main_3: ['triage', 'orchestrator', S, 0.021],
    msg_main_4: ['unattributed', 'orchestrator', S, 0.0015],
    msg_main_5: ['spec', 'orchestrator', S, 0.0095],
    msg_tri_1: ['triage', 'factory:factory-triager', 'claude-haiku-5-5', 0.00056],
    msg_spec_1: ['spec', 'factory:factory-specifier', 'claude-opus-5-5', 0.0194],
  };
  for (const [id, [stage, agent, model, usd]] of Object.entries(want)) {
    assert.equal(recs[id].stage, stage, id);
    assert.equal(recs[id].agent, agent, id);
    assert.equal(recs[id].model, model, id);
    assert.equal(recs[id].usd, usd, id);
  }
  assert.deepEqual(recs.msg_main_3.tokens, { input: 1000, output: 200, cache_read: 10000, cache_write_5m: 0, cache_write_1h: 4000 });
  assert.equal(readSummary(fx.root, fx.id).usd, 0.05496);
});

test('B-11 duplicate message id counts once, largest output wins', (t) => {
  const tri = (a, b) => [msg('msg_tri_1', at('10:00:20'), 'claude-haiku-5-5', [3000, a, 20000]), msg('msg_tri_1', at('10:00:30'), 'claude-haiku-5-5', [3000, b, 20000])];
  let fx = fxBasic(t);
  refresh(fx);
  assert.equal(records(fx).filter((r) => r.id === 'msg_tri_1').length, 1);
  assert.equal(byId(fx).msg_tri_1.tokens.output, 120);
  fx = fxBasic(t);
  fs.writeFileSync(fx.tri, toText(tri(120, 10)));
  refresh(fx);
  assert.equal(byId(fx).msg_tri_1.tokens.output, 120);
  assert.equal(byId(fx).msg_tri_1.ts, at('10:00:20'));
  fx = fxBasic(t);
  fs.writeFileSync(fx.tri, toText(tri(50, 50)));
  const res = refresh(fx);
  assert.equal(byId(fx).msg_tri_1.ts, at('10:00:30'), 'a tie keeps the line read last');
  assert.equal(res.messages, 6);
  assert.equal(readSummary(fx.root, fx.id).tokens.output, 1170 - 120 + 50);
});

test('B-12 partial trailing line is left for the next refresh', (t) => {
  const { root, claudeDir } = setup(t);
  const id = 'run-partial-line';
  addRun(root, { id, events: [hook(at('10:05:00'), 'Stop', 'S1')] });
  const complete = toText([msg('m1', at('10:00:10'), S, [100, 10])]);
  const second = msg('m2', at('10:00:20'), S, [200, 20]);
  second.message.note = 'euro € sign';
  const bytes = Buffer.from(JSON.stringify(second) + '\n');
  const cut = bytes.indexOf(0xe2) + 1; // splits the 3-byte character
  const file = path.join(claudeDir, 'projects', '-proj', 'S1.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([Buffer.from(complete), bytes.subarray(0, cut)]));
  const fx = { root, claudeDir, id };
  assert.equal(refresh(fx).messages, 1);
  assert.equal(readSummary(root, id).skipped_lines.malformed, 0);
  assert.equal(state(fx).files[file].offset, Buffer.byteLength(complete));
  fs.appendFileSync(file, bytes.subarray(cut));
  assert.equal(refresh(fx).messages, 2);
  assert.equal(readSummary(root, id).skipped_lines.malformed, 0);
  assert.equal(records(fx).filter((r) => r.id === 'm2').length, 1);
  assert.equal(refresh(fx).status, 'unchanged');
});

test('B-13 malformed line is counted and not thrown', (t) => {
  const { root, claudeDir } = setup(t);
  const fx = { root, claudeDir, id: 'run-bad' };
  addRun(root, { id: fx.id, events: [hook(at('10:05:00'), 'Stop', 'S1')] });
  const file = transcript(claudeDir, '-proj/S1.jsonl', [msg('a', at('10:00:10'), S, [1, 1]), '{"type":"assistant","message":', msg('b', at('10:00:20'), S, [1, 1])]);
  assert.doesNotThrow(() => refresh(fx));
  assert.equal(readSummary(root, fx.id).skipped_lines.malformed, 1);
  assert.equal(readSummary(root, fx.id).messages, 2);
  assert.equal(refresh(fx).status, 'unchanged');
  fs.appendFileSync(file, toText([msg('c', at('10:00:30'), S, [1, 1])]));
  refresh(fx);
  assert.equal(readSummary(root, fx.id).skipped_lines.malformed, 1);
  assert.equal(readSummary(root, fx.id).messages, 3);
});

test('B-14 subagent file attribution by SubagentStart', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  const r = byId(fx);
  assert.equal(r.msg_tri_1.agent_id, 'aTri');
  assert.equal(r.msg_tri_1.agent, 'factory:factory-triager');
  assert.equal(r.msg_tri_1.stage, 'triage');
  assert.equal(r.msg_tri_1.session, 'S1');
  assert.equal(r.msg_spec_1.agent, 'factory:factory-specifier');
  assert.equal(r.msg_spec_1.stage, 'spec');
  assert.equal(r.msg_main_2.agent_id, null);
  assert.equal(r.msg_other_1, undefined);
  assert.equal(readSummary(fx.root, fx.id).transcripts, 3);
});

test('B-15 stage windows and unattributed messages', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  const r = byId(fx);
  assert.equal(r.msg_main_3.stage, 'triage');
  assert.equal(r.msg_main_5.stage, 'spec');
  assert.equal(r.msg_main_2.stage, 'unattributed');
  assert.equal(r.msg_main_4.stage, 'unattributed');
  const s = readSummary(fx.root, fx.id);
  assert.deepEqual(s.by_stage.triage.usd, 0.02156);
  assert.deepEqual(s.by_stage.spec.usd, 0.0289);
  assert.deepEqual(s.by_stage.unattributed.usd, 0.0045);
  assert.equal(s.by_stage.unattributed.messages, 2);
  // a second window of the same stage takes later messages
  appendEvents(fx.root, fx.id, [ev(at('10:02:30'), 'stage.start', { stage: 'triage' }), hook(at('10:04:00'), 'Stop', 'S1')]);
  refresh(fx);
  assert.equal(byId(fx).msg_main_6.stage, 'triage');
});

test('B-16 fx-shared-session time windows', (t) => {
  const fx = fxSharedSession(t);
  const ids = (run) => {
    refreshCost(fx.root, run, { claudeDir: fx.claudeDir });
    return readRecords(fx.root, run).map((r) => r.id);
  };
  assert.deepEqual(ids('old'), ['msg_0910']);
  assert.deepEqual(ids('new'), ['msg_1010']);
});

test('B-17 pending line counts once the window grows', (t) => {
  const fx = fxBasic(t);
  assert.equal(refresh(fx).messages, 6);
  const size = fs.statSync(fx.main).size;
  assert.ok(state(fx).files[fx.main].offset < size, 'the offset stops before the pending line');
  appendEvents(fx.root, fx.id, [hook(at('10:04:00'), 'Stop', 'S1')]);
  const res = refresh(fx);
  assert.equal(res.messages, 7);
  assert.equal(records(fx).filter((r) => r.id === 'msg_main_6').length, 1);
  assert.equal(byId(fx).msg_main_6.stage, 'spec');
  assert.equal(state(fx).files[fx.main].offset, size);
  assert.equal(refresh(fx).messages, 7);
});

test('B-18 cache-write fallback and token coercion', (t) => {
  const { root, claudeDir } = setup(t);
  const fx = { root, claudeDir, id: 'run-coerce' };
  addRun(root, { id: fx.id, events: [hook(at('10:05:00'), 'Stop', 'S1')] });
  const odd = msg('odd', at('10:00:20'), S, [0, 0, 0, 1000, 4000]);
  delete odd.message.usage.output_tokens;
  odd.message.usage.input_tokens = '7';
  odd.message.usage.cache_read_input_tokens = -5;
  transcript(claudeDir, '-proj/S1.jsonl', [msg('flat', at('10:00:10'), S, [10, 10], { flatWrites: 2000 }), odd]);
  refresh(fx);
  const r = byId(fx);
  assert.equal(r.flat.tokens.cache_write_5m, 2000);
  assert.equal(r.flat.tokens.cache_write_1h, 0);
  assert.deepEqual(r.odd.tokens, { input: 0, output: 0, cache_read: 0, cache_write_5m: 1000, cache_write_1h: 4000 });
});

test('B-19 fx-unknown-model gives null usd and is listed', (t) => {
  const fx = fxUnknownModel(t);
  refresh(fx);
  const s = readSummary(fx.root, fx.id);
  assert.equal(byId(fx).msg_future.usd, null);
  assert.equal(s.tokens.input, 2000);
  assert.equal(s.tokens.output, 200);
  assert.deepEqual(s.unpriced, ['claude-future-9']);
  assert.equal(s.usd, 0.003);
  assert.equal(s.by_model['claude-future-9'].usd, null);
  assert.equal(s.by_model[S].usd, 0.003);
  assert.equal(s.by_model['claude-future-9'].messages, 1);
});

/** One run with a standard-speed message from each 5-6 model. */
function fxFiveSix(t, yaml = '') {
  const { root, claudeDir } = setup(t, yaml);
  const id = 'run-5-6';
  addRun(root, { id, events: [hook(at('10:05:00'), 'Stop', 'S1')] });
  const tokens = [1000, 500, 2000, 4000, 8000];
  transcript(claudeDir, '-proj/S1.jsonl', [msg('o', at('10:00:10'), 'claude-opus-5-6', tokens), msg('s', at('10:00:20'), 'claude-sonnet-5-6', tokens)]);
  return { root, claudeDir, id };
}

test('opus-5-6 and sonnet-5-6 usage is priced in the run summary', (t) => {
  const fx = fxFiveSix(t);
  refresh(fx);
  const s = readSummary(fx.root, fx.id);
  assert.equal(s.by_model['claude-opus-5-6'].usd, 0.0984);
  assert.equal(s.by_model['claude-sonnet-5-6'].usd, 0.0492);
  assert.equal(s.usd, 0.1476);
  assert.deepEqual(s.unpriced, []);
  assert.equal(s.as_of, '2026-12-22');
});

test('a stored unpriced 5-6 run is priced on the next refresh', (t) => {
  const fx = fxFiveSix(t, 'pricing:\n  models:\n    claude-sonnet-5-6: { input: "x" }\n');
  refresh(fx);
  assert.deepEqual(readSummary(fx.root, fx.id).unpriced, ['claude-sonnet-5-6']);
  fs.writeFileSync(path.join(fx.root, '.factory', 'factory.yaml'), 'execution: { mode: host }\n');
  assert.equal(refresh(fx).bytes_read, 0);
  const s = readSummary(fx.root, fx.id);
  assert.equal(s.usd, 0.1476);
  assert.deepEqual(s.unpriced, []);
  assert.equal(s.as_of, '2026-12-22');
});

test('B-20 fx-no-transcripts gives coverage none and usd null', (t) => {
  const fx = fxNoTranscripts(t);
  const res = refresh(fx);
  assert.equal(res.coverage, 'none');
  const s = readSummary(fx.root, fx.id);
  assert.equal(s.coverage, 'none');
  assert.equal(s.messages, 0);
  assert.equal(s.usd, null);
  assert.deepEqual(s.tokens, { input: 0, output: 0, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0 });
  assert.deepEqual(s.sessions_missing, ['agy-conv-1']);
  assert.equal(s.transcripts, 0);
  assert.equal(read(cost(fx, 'records.jsonl')), '');
  assert.equal(refresh(fx).status, 'unchanged');
});

test('B-21 fx-partial gives partial coverage', (t) => {
  const fx = fxPartial(t);
  const res = refresh(fx);
  assert.equal(res.messages, 1);
  const s = readSummary(fx.root, fx.id);
  assert.equal(s.coverage, 'partial');
  assert.deepEqual(s.sessions_missing, ['S2']);
  assert.deepEqual(s.agents_missing, ['bGone']);
  assert.equal(byId(fx).msg_here.agent, 'factory:factory-triager');
});

test('B-22 file shapes and consistent sums', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  const recs = records(fx);
  const keys = ['id', 'ts', 'session', 'agent_id', 'agent', 'stage', 'model', 'speed', 'tokens', 'usd'];
  for (const r of recs) {
    assert.deepEqual(Object.keys(r), keys);
    assert.deepEqual(Object.keys(r.tokens), ['input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h']);
  }
  const sorted = [...recs].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.id < b.id ? -1 : 1));
  assert.deepEqual(recs.map((r) => r.id), sorted.map((r) => r.id));
  const s = readSummary(fx.root, fx.id);
  assert.deepEqual(Object.keys(s), ['version', 'run', 'generated', 'as_of', 'coverage', 'transcripts', 'sessions_missing', 'agents_missing', 'messages', 'skipped_lines', 'tokens', 'usd', 'unpriced', 'assumed', 'problems', 'by_stage', 'by_agent', 'by_model', 'models']);
  assert.equal(s.version, 1);
  assert.equal(s.run, fx.id);
  assert.equal(s.as_of, '2026-12-22');
  assert.deepEqual(s.tokens, { input: 7600, output: 1170, cache_read: 35000, cache_write_5m: 3000, cache_write_1h: 4000 });
  assert.equal(s.skipped_lines.malformed, 1);
  assert.equal(s.usd, 0.05496);
  assert.deepEqual(s.assumed, ['claude-haiku-5-5.cache_read']);
  assert.deepEqual(s.problems, []);
  for (const group of ['by_stage', 'by_agent', 'by_model']) {
    near(Object.values(s[group]).reduce((x, g) => x + g.usd, 0), s.usd, group);
    assert.equal(Object.values(s[group]).reduce((x, g) => x + g.messages, 0), 6, group);
  }
  assert.equal(s.by_agent.orchestrator.usd, 0.035);
  assert.equal(s.by_agent['factory:factory-triager'].usd, 0.00056);
  assert.equal(s.by_agent['factory:factory-specifier'].usd, 0.0194);
  assert.equal(s.by_model[S].usd, 0.035);
  assert.equal(s.by_model[S].messages, 4);
  assert.equal(s.models.length, 3);
  assert.deepEqual(s.models.find((m) => m.model === S), { model: S, speed: 'standard', long: false, messages: 4, tokens: { input: 4500, output: 650, cache_read: 10000, cache_write_5m: 1000, cache_write_1h: 4000 }, usd: 0.035 });
  for (const name of ['records.jsonl', 'summary.json', 'state.json']) assert.doesNotMatch(read(cost(fx, name)), /secret text/);
});

test('B-23 incremental refresh reads only appended bytes and equals a full read', (t) => {
  const fx = bulk(t, 20000);
  assert.equal(refresh(fx).messages, 20000);
  const extra = [20000, 20001, 20002].map(fx.line);
  fs.appendFileSync(fx.file, toText(extra));
  const res = refresh(fx);
  assert.equal(res.status, 'updated');
  assert.equal(res.bytes_read, Buffer.byteLength(toText(extra)));
  assert.equal(res.added, 3);
  assert.equal(res.messages, 20003);
  const bytes = read(cost(fx, 'records.jsonl'));
  const summary = readSummary(fx.root, fx.id);
  fs.rmSync(costDir(fx.root, fx.id), { recursive: true });
  const full = refresh(fx);
  assert.equal(full.bytes_read, fs.statSync(fx.file).size);
  assert.equal(read(cost(fx, 'records.jsonl')), bytes);
  assert.deepEqual(withoutGenerated(readSummary(fx.root, fx.id)), withoutGenerated(summary));
});

test('B-24 same message id across incremental reads', (t) => {
  const fx = fxBasic(t);
  const tri = (out) => msg('msg_tri_1', at('10:00:30'), 'claude-haiku-5-5', [3000, out, 20000]);
  fs.writeFileSync(fx.tri, toText([tri(10)]));
  refresh(fx);
  assert.equal(byId(fx).msg_tri_1.tokens.output, 10);
  fs.appendFileSync(fx.tri, toText([tri(120)]));
  const res = refresh(fx);
  assert.equal(res.added, 1);
  assert.equal(records(fx).filter((r) => r.id === 'msg_tri_1').length, 1);
  assert.equal(byId(fx).msg_tri_1.tokens.output, 120);
  assert.equal(readSummary(fx.root, fx.id).tokens.output, 1170);
  assert.equal(readSummary(fx.root, fx.id).messages, 6);
  fs.appendFileSync(fx.tri, toText([tri(50)]));
  refresh(fx);
  assert.equal(byId(fx).msg_tri_1.tokens.output, 120);
  assert.equal(readSummary(fx.root, fx.id).tokens.output, 1170);
});

test('B-25 repeated refresh changes nothing', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  const before = snap(fx);
  for (let i = 0; i < 3; i++) {
    const res = refresh(fx);
    assert.equal(res.status, 'unchanged');
    assert.equal(res.bytes_read, 0);
    assert.equal(res.added, 0);
    assert.equal(res.messages, 6);
    assert.equal(res.usd, 0.05496);
    assert.deepEqual(snap(fx), before);
  }
});

test('B-26 replaced transcript triggers a rebuild', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  fs.writeFileSync(fx.main, toText(['n1', 'n2', 'n3', 'n4', 'n5'].map((id, i) => msg(`new_${id}`, at(`10:00:0${i + 1}`), S, [10, 1]))));
  const res = refresh(fx);
  assert.equal(res.status, 'updated');
  assert.equal(res.bytes_read, [fx.main, fx.tri, fx.spec].reduce((n, f) => n + fs.statSync(f).size, 0));
  const ids = records(fx).map((r) => r.id).sort();
  assert.deepEqual(ids, ['msg_spec_1', 'msg_tri_1', 'new_n1', 'new_n2', 'new_n3', 'new_n4', 'new_n5']);
  assert.equal(new Set(ids).size, ids.length);
});

test('B-27 no downgrade, force overrides', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  const before = snap(fx);
  fs.rmSync(fx.main);
  const res = refresh(fx);
  assert.equal(res.status, 'kept');
  assert.deepEqual(snap(fx), before);
  // replaced by a shorter file: same outcome
  fs.writeFileSync(fx.main, toText([msg('x', at('10:00:03'), S, [1, 1])]));
  assert.equal(refresh(fx).status, 'kept');
  assert.deepEqual(snap(fx), before);
  fs.rmSync(fx.main);
  const forced = refresh(fx, { force: true });
  assert.equal(forced.status, 'updated');
  const s = readSummary(fx.root, fx.id);
  assert.equal(s.messages, 2);
  assert.equal(s.coverage, 'partial');
  assert.equal(s.transcripts, 2);
  assert.equal(refresh(fx).status, 'unchanged');
});

test('B-27 kept result carries a reason', (t) => {
  const fx = fxBasic(t);
  assert.equal(refresh(fx).reason, undefined);
  fs.rmSync(fx.main);
  const gone = refresh(fx);
  assert.deepEqual([gone.status, gone.reason], ['kept', 'missing_transcript']);
  assert.equal(refresh(fx).reason, 'missing_transcript');
  fs.writeFileSync(fx.main, toText([msg('x', at('10:00:03'), S, [1, 1])]));
  const shorter = refresh(fx);
  assert.deepEqual([shorter.status, shorter.reason], ['kept', 'downgrade']);
  fs.rmSync(fx.main);
  const forced = refresh(fx, { force: true });
  assert.equal(forced.status, 'updated');
  assert.equal(forced.reason, undefined);
});

test('B-27b new messages in other files are still counted after a transcript vanished', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  const before = JSON.parse(JSON.stringify(readSummary(fx.root, fx.id)));
  fs.rmSync(fx.main);
  assert.equal(refresh(fx).status, 'kept');
  fs.appendFileSync(fx.spec, toText([msg('msg_spec_2', at('10:01:50'), S, [10, 20])]));
  const res = refresh(fx);
  assert.equal(res.status, 'updated');
  assert.equal(res.added, 1);
  const ids = records(fx).map((r) => r.id).sort();
  assert.deepEqual(ids, ['msg_main_2', 'msg_main_3', 'msg_main_4', 'msg_main_5', 'msg_spec_1', 'msg_spec_2', 'msg_tri_1']);
  const s = readSummary(fx.root, fx.id);
  assert.equal(s.messages, before.messages + 1);
  assert.equal(s.coverage, 'partial');
  assert.ok(Object.keys(state(fx).files).includes(fx.main));
  assert.ok(s.tokens.output >= before.tokens.output + 20);
  assert.equal(refresh(fx).status, 'kept');
});

test('B-27c a vanished transcript does not make every later refresh re-read the others', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  fs.rmSync(fx.main);
  const first = refresh(fx);
  assert.equal(first.status, 'kept');
  const before = snap(fx);
  for (let i = 0; i < 2; i++) {
    const again = refresh(fx);
    assert.equal(again.status, 'kept');
    assert.equal(again.bytes_read, 0);
    assert.equal(again.added, 0);
    assert.deepEqual(snap(fx), before);
  }
});

test('B-28 concurrent refreshes from four processes', async (t) => {
  const fx = bulk(t, 4000, 'run-conc');
  const copy = path.join(path.dirname(fx.root), `${path.basename(fx.root)}-copy`);
  fs.cpSync(fx.root, copy, { recursive: true });
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  const startAt = String(Date.now() + 600);
  const results = await Promise.all([1, 2, 3, 4].map(() => new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(HERE, 'cost-worker.mjs'), fx.root, fx.id, fx.claudeDir, startAt]);
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => resolve({ code, out, err }));
  })));
  for (const r of results) assert.equal(r.code, 0, r.err);
  const statuses = results.map((r) => JSON.parse(r.out).status);
  assert.ok(statuses.every((s) => ['updated', 'unchanged', 'busy'].includes(s)), statuses.join());
  assert.ok(statuses.includes('updated'), statuses.join());
  refreshCost(copy, fx.id, { claudeDir: fx.claudeDir });
  const ids = records(fx).map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 4000);
  assert.equal(read(cost(fx, 'records.jsonl')), read(costPath(copy, fx.id, 'records.jsonl')));
  assert.deepEqual(fs.readdirSync(costDir(fx.root, fx.id)).sort(), ['records.jsonl', 'state.json', 'summary.json']);
  assert.equal(refresh(fx).status, 'unchanged');
});

test('B-29 fresh lock returns busy', (t) => {
  const fx = fxBasic(t);
  fs.mkdirSync(costDir(fx.root, fx.id), { recursive: true });
  fs.writeFileSync(cost(fx, 'refresh.lock'), '{"pid":1,"token":"x"}');
  const t0 = Date.now();
  const res = refresh(fx, { waitMs: 0 });
  assert.equal(res.status, 'busy');
  assert.ok(Date.now() - t0 < 200);
  assert.deepEqual(fs.readdirSync(costDir(fx.root, fx.id)), ['refresh.lock']);
  const t1 = Date.now();
  assert.equal(refresh(fx, { waitMs: 300 }).status, 'busy');
  assert.ok(Date.now() - t1 >= 250);
  assert.ok(fs.existsSync(cost(fx, 'refresh.lock')));
});

test('B-30 stale lock is taken over', (t) => {
  const fx = fxBasic(t);
  fs.mkdirSync(costDir(fx.root, fx.id), { recursive: true });
  const lock = cost(fx, 'refresh.lock');
  fs.writeFileSync(lock, '{"pid":1,"token":"x"}');
  const old = new Date(Date.now() - 2 * 60 * 1000);
  fs.utimesSync(lock, old, old);
  assert.ok(Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS);
  assert.equal(LOCK_STALE_MS, 30000);
  assert.equal(refresh(fx).status, 'updated');
  assert.deepEqual(fs.readdirSync(costDir(fx.root, fx.id)).sort(), ['records.jsonl', 'state.json', 'summary.json']);
});

test('B-30b stale lock that cannot be removed returns busy and does not hang', (t) => {
  // chmod would not block root (the sandbox user), so the rename is made to fail another way: the child
  // first creates a non-empty directory at the rename target (refresh.lock.stale.<its pid>), which gives EISDIR.
  const fx = fxBasic(t);
  fs.mkdirSync(costDir(fx.root, fx.id), { recursive: true });
  const lock = cost(fx, 'refresh.lock');
  fs.writeFileSync(lock, '{"pid":1,"token":"x"}');
  const old = new Date(Date.now() - 2 * 60 * 1000);
  fs.utimesSync(lock, old, old);
  const code = `import fs from 'node:fs';
    import { refreshCost } from ${JSON.stringify(pathToFileURL(path.join(HERE, '..', 'lib', 'cost.mjs')).href)};
    fs.mkdirSync(${JSON.stringify(lock)} + '.stale.' + process.pid + '/blocker', { recursive: true });
    const r = refreshCost(${JSON.stringify(fx.root)}, ${JSON.stringify(fx.id)}, { claudeDir: ${JSON.stringify(fx.claudeDir)}, waitMs: 0 });
    process.stdout.write(JSON.stringify(r));`;
  // a hard timeout turns a regression (an endless loop) into a failure instead of a hung suite
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 10000 });
  assert.equal(child.error, undefined, 'refreshCost did not return in time');
  assert.equal(child.status, 0, child.stderr);
  assert.equal(JSON.parse(child.stdout).status, 'busy');
  assert.ok(fs.existsSync(lock));
});

test('B-31 missing or inconsistent state rebuilds without duplicates', (t) => {
  const fx = fxBasic(t);
  refresh(fx);
  const original = read(cost(fx, 'records.jsonl'));
  fs.rmSync(cost(fx, 'state.json'));
  refresh(fx);
  assert.equal(read(cost(fx, 'records.jsonl')), original);
  assert.equal(readSummary(fx.root, fx.id).messages, 6);
  assert.ok(fs.existsSync(cost(fx, 'state.json')));
  fs.writeFileSync(cost(fx, 'records.jsonl'), original.split('\n').slice(1).join('\n'));
  refresh(fx);
  assert.equal(read(cost(fx, 'records.jsonl')), original);
  assert.equal(readSummary(fx.root, fx.id).messages, 6);
  fs.writeFileSync(cost(fx, 'state.json'), '{not json');
  refresh(fx);
  assert.equal(read(cost(fx, 'records.jsonl')), original);
  assert.equal(state(fx).version, 1);
});

test('B-32 price change reprices stored records without reading', (t) => {
  const fx = fxBasic(t);
  const yaml = (extra) => fs.writeFileSync(path.join(fx.root, '.factory', 'factory.yaml'), `execution: { mode: host }\n${extra}`);
  refresh(fx);
  const original = read(cost(fx, 'records.jsonl'));
  const hash = state(fx).price_hash;
  yaml('pricing:\n  models:\n    claude-sonnet-5-5: { output: 12 }\n');
  const res = refresh(fx);
  assert.equal(res.bytes_read, 0);
  assert.equal(res.status, 'updated');
  assert.equal(byId(fx).msg_main_2.usd, 0.0032);
  assert.equal(readSummary(fx.root, fx.id).usd, 0.05626);
  assert.notEqual(state(fx).price_hash, hash);
  yaml('');
  const back = refresh(fx);
  assert.equal(back.bytes_read, 0);
  assert.equal(read(cost(fx, 'records.jsonl')), original);
  assert.equal(readSummary(fx.root, fx.id).usd, 0.05496);
  assert.equal(state(fx).price_hash, hash);
});

test('B-33 unsafe ids and malformed events are ignored', (t) => {
  const { root, claudeDir } = setup(t);
  const fx = { root, claudeDir, id: 'run-unsafe' };
  addRun(root, {
    id: fx.id,
    events: [
      hook(at('10:00:10'), 'PreToolUse', '../../etc/passwd'),
      hook(at('10:00:11'), 'SubagentStart', 'S1', { agent: 'x', agent_id: '../x' }),
      hook(at('10:05:00'), 'Stop', 'S1'),
    ],
  });
  fs.appendFileSync(runPath(root, fx.id, 'events.jsonl'), '{this is not json\n');
  transcript(claudeDir, '-proj/S1.jsonl', [msg('ok', at('10:00:20'), S, [1, 1])]);
  fs.mkdirSync(path.join(claudeDir, 'etc'), { recursive: true });
  fs.writeFileSync(path.join(claudeDir, 'etc', 'passwd.jsonl'), toText([msg('evil', at('10:00:20'), S, [9, 9])]));
  assert.doesNotThrow(() => refresh(fx));
  const s = readSummary(root, fx.id);
  assert.deepEqual(records(fx).map((r) => r.id), ['ok']);
  assert.deepEqual(s.sessions_missing, []);
  assert.deepEqual(s.agents_missing, []);
  assert.equal(s.coverage, 'full');
});

test('B-34 unknown or bad run throws FactoryError', (t) => {
  const { root, claudeDir } = setup(t);
  assert.throws(() => refreshCost(root, 'nope', { claudeDir }), (e) => e instanceof FactoryError && e.message === 'run not found: nope');
  assert.throws(() => refreshCost(root, 'a b', { claudeDir }), (e) => e instanceof FactoryError && e.message === 'bad run id: a b');
  assert.equal(fs.existsSync(path.join(root, '.factory', 'runs')), false);
});

test('B-35 lines that never count', (t) => {
  const { root, claudeDir } = setup(t);
  const fx = { root, claudeDir, id: 'run-ignored' };
  addRun(root, { id: fx.id, events: [hook(at('10:05:00'), 'Stop', 'S1')] });
  const noUsage = msg('nousage', at('10:00:10'), S, [1, 1]);
  delete noUsage.message.usage;
  const noId = msg('noid', at('10:00:11'), S, [1, 1]);
  delete noId.message.id;
  transcript(claudeDir, '-proj/S1.jsonl', [
    { type: 'user', timestamp: at('10:00:01'), message: { role: 'user', content: 'x' } },
    { type: 'summary', summary: 'x', leafUuid: 'y' },
    noUsage,
    noId,
    msg('synthetic', at('10:00:12'), '<synthetic>', [5, 5]),
    msg('real', at('10:00:13'), S, [1, 1]),
  ]);
  refresh(fx);
  assert.deepEqual(records(fx).map((r) => r.id), ['real']);
  assert.equal(readSummary(root, fx.id).skipped_lines.malformed, 0);
});

test('B-36 cost.mjs imports with no side effects and no CLI coupling', (t) => {
  const src = read(path.join(HERE, '..', 'lib', 'cost.mjs'));
  assert.doesNotMatch(src, /console\./);
  assert.doesNotMatch(src, /process\.exit/);
  assert.doesNotMatch(src, /factoryctl\.mjs/);
  const fx = fxBasic(t);
  const cwd = path.dirname(fx.root);
  const probe = fs.mkdtempSync(path.join(cwd, 'probe-'));
  t.after(() => fs.rmSync(probe, { recursive: true, force: true }));
  const url = pathToFileURL(path.join(HERE, '..', 'lib', 'cost.mjs')).href;
  const code = `import(${JSON.stringify(url)}).then((m) => { m.refreshCost(${JSON.stringify(fx.root)}, ${JSON.stringify(fx.id)}, { claudeDir: ${JSON.stringify(fx.claudeDir)} }); });`;
  const imported = spawnSync(process.execPath, ['-e', `import(${JSON.stringify(url)})`], { cwd: probe, encoding: 'utf8' });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout + imported.stderr, '');
  assert.deepEqual(fs.readdirSync(probe), []);
  const called = spawnSync(process.execPath, ['-e', code], { cwd: probe, encoding: 'utf8' });
  assert.equal(called.status, 0, called.stderr);
  assert.equal(called.stdout + called.stderr, '');
  assert.ok(fs.existsSync(cost(fx, 'summary.json')));
});
