import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AS_OF, KINDS, LONG_PROMPT_OVER, FAST_DOUBLED, DEFAULT_PRICES, priceTable, lookup, messageUsd, repriceRows } from '../lib/pricing.mjs';
import { loadConfig } from '../lib/config.mjs';
import { handleHook } from '../lib/hook.mjs';

const B02 = { input: 1000, output: 500, cache_read: 2000, cache_write_5m: 4000, cache_write_1h: 8000 };
const tok = (o) => ({ input: 0, output: 0, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0, ...o });
const T = () => priceTable().table;
const withModels = (models) => priceTable({ pricing: { models } });

test('B-01 default price table has the 16 models, AS_OF and the assumed flag', () => {
  assert.equal(AS_OF, '2026-12-22');
  assert.deepEqual(KINDS, ['input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h']);
  assert.equal(LONG_PROMPT_OVER, 100000);
  assert.deepEqual(FAST_DOUBLED, ['claude-opus-5-6', 'claude-opus-5-5', 'claude-fable-5-2']);
  assert.equal(Object.keys(DEFAULT_PRICES).length, 16);
  const { table, problems } = priceTable();
  assert.equal(table.as_of, '2026-12-22');
  assert.deepEqual(problems, []);
  const want = {
    'claude-opus-5-6': [4, 20, 0.2],
    'claude-sonnet-5-6': [2, 10, 0.1],
    'claude-opus-5-5': [4, 20, 0.2],
    'claude-sonnet-5-5': [2, 10, 0.1],
    'claude-haiku-5-5': [0.1, 0.5, 0.01],
    'claude-fable-5-2': [8, 40, 0.2],
    'claude-mythos-5-2': [8, 40, 0.2],
    'claude-fable-5-1': [10, 50, 0.25],
    'claude-fable-5': [10, 50, 1],
    'claude-mythos-5-1': [10, 50, 0.25],
    'claude-opus-5': [5, 25, 0.5],
    'claude-opus-4-8': [5, 25, 0.5],
    'claude-opus-4-7': [5, 25, 0.5],
    'claude-opus-4-6': [5, 25, 0.5],
    'claude-sonnet-5': [2, 10, 0.2],
    'claude-sonnet-4-6': [3, 15, 0.3],
  };
  assert.deepEqual(Object.keys(table.models).sort(), Object.keys(want).sort());
  for (const [id, [input, output, cache_read]] of Object.entries(want)) {
    const e = table.models[id];
    assert.equal(e.rates.input, input, id);
    assert.equal(e.rates.output, output, id);
    assert.equal(e.rates.cache_read, cache_read, id);
    assert.equal(e.cache_read_assumed, id === 'claude-haiku-5-5', id);
    assert.equal(e.fast_multiplier, FAST_DOUBLED.includes(id) ? 2 : 1, id);
    if (id !== 'claude-haiku-5-5') assert.equal(e.long_prompt, null, id);
  }
  assert.deepEqual(table.models['claude-haiku-5-5'].long_prompt, { input: 0.5, output: 2.5, cache_read: 0.05, cache_write_5m: 0.625, cache_write_1h: 1 });
});

test('B-02 cache writes are derived and USD follows the formula', () => {
  const t = T();
  assert.equal(t.models['claude-opus-5-5'].rates.cache_write_5m, 5);
  assert.equal(t.models['claude-opus-5-5'].rates.cache_write_1h, 8);
  assert.equal(t.models['claude-haiku-5-5'].rates.cache_write_5m, 0.125);
  assert.equal(t.models['claude-haiku-5-5'].rates.cache_write_1h, 0.2);
  assert.equal(messageUsd(t, 'claude-opus-5-5', B02, 'standard'), 0.0984);
  assert.equal(messageUsd(t, 'claude-opus-5-5', B02), 0.0984);
});

test('B-03 lookup is exact, then date-stripped, then null', () => {
  const t = T();
  const a = lookup(t, 'claude-sonnet-5-5');
  const b = lookup(t, 'claude-sonnet-5-5-20261103');
  assert.equal(a.id, 'claude-sonnet-5-5');
  assert.equal(b.id, 'claude-sonnet-5-5');
  assert.deepEqual(a.entry.rates, b.entry.rates);
  for (const m of ['claude-opus-4-5', 'claude-sonnet-5-5-2026110', 'gpt-x', undefined]) assert.equal(lookup(t, m), null, String(m));
  const o = withModels({ 'claude-sonnet-5-5-20261103': { input: 1, output: 1, cache_read: 1 } }).table;
  assert.equal(lookup(o, 'claude-sonnet-5-5-20261103').id, 'claude-sonnet-5-5-20261103');
  assert.equal(lookup(o, 'claude-sonnet-5-5-20261103').entry.rates.input, 1);
});

test('B-04 fast speed doubles opus-5-6, opus-5-5 and fable-5-2 only', () => {
  const t = T();
  assert.equal(messageUsd(t, 'claude-opus-5-6', B02, 'fast'), 0.1968);
  assert.equal(messageUsd(t, 'claude-sonnet-5-6', B02, 'fast'), 0.0492);
  assert.equal(messageUsd(t, 'claude-opus-5-5', B02, 'fast'), 0.1968);
  assert.equal(messageUsd(t, 'claude-fable-5-2', tok({ input: 1000000 }), 'standard'), 8);
  assert.equal(messageUsd(t, 'claude-fable-5-2', tok({ input: 1000000 }), 'fast'), 16);
  assert.equal(messageUsd(t, 'claude-opus-5-5-20261103', B02, 'fast'), 0.1968);
  for (const m of ['claude-sonnet-5-6', 'claude-sonnet-5-5', 'claude-opus-5']) {
    assert.equal(messageUsd(t, m, B02, 'fast'), messageUsd(t, m, B02, 'standard'), m);
  }
  const o = withModels({ 'claude-opus-5-5': { input: 10 } }).table;
  assert.equal(messageUsd(o, 'claude-opus-5-5', tok({ input: 1000000 }), 'standard'), 10);
  assert.equal(messageUsd(o, 'claude-opus-5-5', tok({ input: 1000000 }), 'fast'), 20);
});

test('5-6 models match dated ids, have no long rate, and near misses stay unpriced', () => {
  const t = T();
  for (const id of ['claude-opus-5-6', 'claude-sonnet-5-6']) assert.equal(lookup(t, `${id}-20261222`)?.id, id);
  assert.equal(messageUsd(t, 'claude-opus-5-6', tok({ input: 200000 })), 0.8);
  assert.equal(messageUsd(t, 'claude-sonnet-5-6', tok({ input: 200000 })), 0.4);
  for (const m of ['claude-opus-5-7', 'claude-sonnet-5-6-2026122']) assert.equal(messageUsd(t, m, B02), null, m);
});

test('a partial override of a 5-6 model merges with its default', () => {
  const { table, problems } = withModels({ 'claude-sonnet-5-6': { output: 12 } });
  assert.deepEqual(problems, []);
  const r = table.models['claude-sonnet-5-6'].rates;
  assert.equal(r.input, 2);
  assert.equal(r.output, 12);
  assert.equal(r.cache_read, 0.1);
});

test('fable-5 cache reads cost $1 per million; fable-5-1 and mythos-5-1 stay at 0.25', () => {
  const t = T();
  const million = tok({ cache_read: 1000000 });
  // one million cache read tokens, priced per message with no long rate
  assert.equal(messageUsd(t, 'claude-fable-5', million), 1);
  assert.equal(messageUsd(t, 'claude-fable-5-1', million), 0.25);
  assert.equal(messageUsd(t, 'claude-mythos-5-1', million), 0.25);
});

test('B-05 haiku long-prompt rule at the 100000 boundary', () => {
  const t = T();
  const h = 'claude-haiku-5-5';
  assert.equal(messageUsd(t, h, tok({ input: 60000, cache_read: 50000, output: 1000 })), 0.035);
  assert.equal(messageUsd(t, h, tok({ input: 60000, cache_read: 40000, output: 1000 })), 0.0069);
  // 100000 is standard, 100001 is long
  assert.equal(messageUsd(t, h, tok({ input: 100000 })), 0.01);
  assert.equal(messageUsd(t, h, tok({ input: 100002 })), 0.050001);
  assert.ok(messageUsd(t, h, tok({ input: 100001 })) > 0.04, 'long rates from 100001');
  // cache writes count toward the prompt; output never does
  assert.equal(messageUsd(t, h, tok({ cache_write_5m: 50000, cache_write_1h: 50001 })), 0.081251);
  assert.equal(messageUsd(t, h, tok({ input: 100000, output: 5000 })), 0.0125);
  // per message, never per total
  assert.equal(messageUsd(t, h, tok({ input: 60000 })), 0.006);
  assert.equal(messageUsd(t, 'claude-sonnet-5-5', tok({ input: 200000 })), 0.4);
});

test('B-06 override merges field by field', () => {
  const { table, problems } = priceTable({ pricing: { models: { 'claude-sonnet-5-5': { output: 12 }, 'claude-test-1': { input: 1, output: 5, cache_read: 0.1 } } } });
  assert.deepEqual(problems, []);
  const s = table.models['claude-sonnet-5-5'].rates;
  assert.equal(s.input, 2);
  assert.equal(s.cache_read, 0.1);
  assert.equal(s.output, 12);
  const t1 = table.models['claude-test-1'];
  assert.equal(t1.rates.cache_write_5m, 1.25);
  assert.equal(t1.rates.cache_write_1h, 2);
  assert.equal(t1.long_prompt, null);
  assert.equal(t1.fast_multiplier, 1);
  const i3 = withModels({ 'claude-sonnet-5-5': { input: 3 } }).table.models['claude-sonnet-5-5'].rates;
  assert.equal(i3.cache_write_5m, 3.75);
  assert.equal(i3.cache_write_1h, 6);
  const w = withModels({ 'claude-sonnet-5-5': { input: 3, cache_write_5m: 9 } }).table.models['claude-sonnet-5-5'].rates;
  assert.equal(w.cache_write_5m, 9);
  assert.equal(w.cache_write_1h, 6);
  const h = withModels({ 'claude-haiku-5-5': { input: 5 } }).table.models['claude-haiku-5-5'];
  assert.equal(h.rates.input, 5);
  assert.deepEqual(h.long_prompt, T().models['claude-haiku-5-5'].long_prompt);
  assert.equal(h.long_prompt.input, 0.5);
});

test('B-07 bad override entries are problems and the model is unpriced', () => {
  const S = 'claude-sonnet-5-5';
  const KEYS = 'input, output, cache_read, cache_write_5m, cache_write_1h';
  const cases = [
    [{ [S]: 5 }, S, `pricing.models.${S}: must be a map of kinds`],
    [{ [S]: null }, S, `pricing.models.${S}: must be a map of kinds`],
    [{ [S]: [1] }, S, `pricing.models.${S}: must be a map of kinds`],
    [{ [S]: { input: '2' } }, S, `pricing.models.${S}.input: must be a non-negative number (got "2")`],
    [{ [S]: { input: -1 } }, S, `pricing.models.${S}.input: must be a non-negative number (got -1)`],
    [{ [S]: { input: true } }, S, `pricing.models.${S}.input: must be a non-negative number (got true)`],
    [{ [S]: { input: Infinity } }, S, `pricing.models.${S}.input: must be a non-negative number (got null)`],
    [{ [S]: { inputt: 1 } }, S, `pricing.models.${S}: unknown key "inputt" (allowed: ${KEYS})`],
    [{ [S]: { long_prompt: {} } }, S, `pricing.models.${S}: unknown key "long_prompt" (allowed: ${KEYS})`],
    [{ 'claude-test-1': { input: 1, output: 5 } }, 'claude-test-1', 'pricing.models.claude-test-1: missing cache_read'],
  ];
  for (const [models, id, problem] of cases) {
    const { table, problems } = withModels(models);
    assert.ok(problems.includes(problem), `${problem} in ${JSON.stringify(problems)}`);
    assert.equal(table.models[id], null, id);
    assert.equal(lookup(table, id), null, id);
    assert.equal(messageUsd(table, id, tok({ input: 1000 })), null, id);
    assert.ok(table.models['claude-opus-5-5'].rates.input === 4, 'unrelated models keep their defaults');
  }
  // 0 is a valid price
  const zero = withModels({ 'claude-sonnet-5-5': { input: 0 } });
  assert.deepEqual(zero.problems, []);
  assert.equal(zero.table.models['claude-sonnet-5-5'].rates.input, 0);
  for (const [cfg, problem] of [[{ pricing: { models: [] } }, 'pricing.models: must be a map'], [{ pricing: 'x' }, 'pricing: must be a map']]) {
    const { table, problems } = priceTable(cfg);
    assert.deepEqual(problems, [problem]);
    assert.deepEqual(table.models, T().models);
  }
  assert.deepEqual(priceTable({}).problems, []);
  assert.deepEqual(priceTable({ pricing: {} }).problems, []);
  assert.doesNotThrow(() => priceTable(null));
});

const gitIn = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });

test('B-08 invalid pricing config neither throws in loadConfig nor disables the human-decision prompt', (t) => {
  for (const pricing of ['pricing: 5', 'pricing: { models: { x: null } }']) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'factory-pricing-')));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    gitIn(root, 'init', '-q', '-b', 'main');
    fs.mkdirSync(path.join(root, '.factory'));
    fs.writeFileSync(path.join(root, '.factory', 'factory.yaml'), `execution: { mode: host }\n${pricing}\n`);
    assert.doesNotThrow(() => loadConfig(root), pricing);
    const ask = handleHook('PreToolUse', { cwd: root, tool_name: 'Bash', tool_input: { command: 'node factoryctl.mjs gate decide spec approve' } });
    assert.equal(JSON.parse(ask.stdout).hookSpecificOutput.permissionDecision, 'ask', pricing);
  }
});

test('B-09 prices appear only in pricing.mjs', () => {
  const core = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const sub of ['lib', 'bin']) {
    for (const f of fs.readdirSync(path.join(core, sub)).filter((x) => x.endsWith('.mjs') && x !== 'pricing.mjs')) {
      const text = fs.readFileSync(path.join(core, sub, f), 'utf8');
      assert.doesNotMatch(text, /claude-(opus|sonnet|haiku|fable|mythos)-\d/, `${sub}/${f}`);
    }
  }
});

test('repriceRows recomputes usd from model buckets with the given table', () => {
  const rows = [
    { run: 'a', models: [{ model: 'claude-opus-5-5', speed: 'fast', long: false, messages: 1, tokens: tok(B02), usd: 1 }, { model: 'claude-haiku-5-5', speed: 'standard', long: true, messages: 1, tokens: tok({ input: 60000, cache_read: 50000, output: 1000 }), usd: 1 }] },
    { run: 'b', models: [{ model: 'claude-future-9', speed: 'standard', long: false, messages: 1, tokens: tok({ input: 5 }), usd: null }] },
    { run: 'c', models: [] },
  ];
  const out = repriceRows(rows, T());
  assert.equal(out.rows[0].usd, 0.2318);
  assert.equal(out.rows[1].usd, null);
  assert.deepEqual(out.rows[1].unpriced, ['claude-future-9']);
  assert.equal(out.rows[2].usd, null);
  assert.equal(out.usd, 0.2318);
  assert.deepEqual(out.unpriced, ['claude-future-9']);
  const o = withModels({ 'claude-opus-5-5': { input: 10 } }).table;
  assert.equal(repriceRows(rows, o).rows[0].usd, Math.round((messageUsd(o, 'claude-opus-5-5', B02, 'fast') + 0.035) * 1e6) / 1e6);
  assert.equal(rows[0].usd, undefined, 'inputs are not mutated');
});
