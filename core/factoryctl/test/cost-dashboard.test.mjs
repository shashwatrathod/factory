import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer, detail } from '../lib/dashboard.mjs';
import { refreshCost, readSummary } from '../lib/cost.mjs';
import { ledgerPath } from '../lib/ledger.mjs';
import * as init from '../lib/init.mjs';
import { tmp, fxBasic, setup, addRun, runPath, costPath } from './cost-fixtures.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const BIN = fileURLToPath(new URL('../bin/factoryctl.mjs', import.meta.url));
const read = (file) => fs.readFileSync(file, 'utf8');

/** Starts the dashboard server on a fixture repo and returns a fetch helper that sends the token. */
async function serve(t, root) {
  const { server, token } = createServer(root);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (url) => {
    const res = await fetch(`${base}${url}`, { headers: { 'x-factory-token': token } });
    const text = await res.text();
    let body = text;
    try { body = JSON.parse(text); } catch { /* plain text artifact */ }
    return { status: res.status, body };
  };
}

const withGates = (fx, id) => fs.mkdirSync(runPath(fx.root, id, 'gates'), { recursive: true });
const writeLedger = (root, lines) => fs.writeFileSync(ledgerPath(root), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));

test('B-59 overview carries cost and ledger', async (t) => {
  const fx = fxBasic(t);
  assert.equal(refreshCost(fx.root, fx.id, { claudeDir: fx.claudeDir }).status, 'updated');
  writeLedger(fx.root, [{ run: 'a', usd: 0.5 }, { run: 'b', usd: null }, { run: 'c', usd: 0.25 }]);
  const get = await serve(t, fx.root);
  const { status, body } = await get('/api/runs');
  assert.equal(status, 200);
  const s = readSummary(fx.root, fx.id);
  assert.deepEqual(body.runs[0].cost, { usd: s.usd, messages: 6, coverage: 'full', as_of: '2026-11-03', unpriced: [], generated: s.generated });
  assert.equal(body.runs[0].cost.usd, 0.05496);
  assert.deepEqual(body.ledger, { runs: 3, usd: 0.75 });
  assert.equal(body.repo, path.basename(fx.root));
  assert.equal(body.error, null);
  assert.equal(typeof body.review_queue_max, 'number');
  assert.deepEqual(body.runs[0].gates, []);
  assert.equal(body.runs[0].id, fx.id);
});

test('B-60 overview without cost data', async (t) => {
  const fx = fxBasic(t);
  const get = await serve(t, fx.root);
  const { status, body } = await get('/api/runs');
  assert.equal(status, 200);
  assert.equal(body.runs[0].cost, null);
  assert.deepEqual(body.ledger, { runs: 0, usd: 0 });
});

test('B-61 corrupt cost file becomes cost error, not 500', async (t) => {
  const fx = fxBasic(t);
  refreshCost(fx.root, fx.id, { claudeDir: fx.claudeDir });
  addRun(fx.root, { id: 'run-good', created: '2026-12-02T10:00:00.000Z' });
  fs.mkdirSync(runPath(fx.root, 'run-good', 'cost'), { recursive: true });
  fs.writeFileSync(costPath(fx.root, 'run-good', 'summary.json'), JSON.stringify({ usd: 1, messages: 2, coverage: 'full', as_of: '2026-11-03', unpriced: [], generated: 'g' }));
  fs.writeFileSync(costPath(fx.root, fx.id, 'summary.json'), '{ not json');
  withGates(fx, fx.id);
  const get = await serve(t, fx.root);
  const list = await get('/api/runs');
  assert.equal(list.status, 200);
  const byId = Object.fromEntries(list.body.runs.map((r) => [r.id, r]));
  assert.equal(typeof byId[fx.id].cost.error, 'string');
  assert.equal(byId['run-good'].cost.usd, 1);
  const one = await get(`/api/runs/${fx.id}`);
  assert.equal(one.status, 200);
  assert.equal(typeof one.body.cost.error, 'string');
  fs.mkdirSync(ledgerPath(fx.root)); // a ledger that cannot be read
  const again = await get('/api/runs');
  assert.equal(again.status, 200);
  assert.equal(again.body.ledger.runs, null);
  assert.equal(again.body.ledger.usd, null);
  assert.equal(typeof again.body.ledger.error, 'string');
});

test('B-62 detail carries a cost object', async (t) => {
  const fx = fxBasic(t);
  withGates(fx, fx.id);
  const get = await serve(t, fx.root);
  const none = await get(`/api/runs/${fx.id}`);
  assert.equal(none.body.cost, null);
  refreshCost(fx.root, fx.id, { claudeDir: fx.claudeDir });
  const { status, body } = await get(`/api/runs/${fx.id}`);
  assert.equal(status, 200);
  const s = readSummary(fx.root, fx.id);
  assert.deepEqual(body.cost, {
    summary: { usd: s.usd, messages: s.messages, coverage: s.coverage, as_of: s.as_of, unpriced: s.unpriced, problems: s.problems, tokens: s.tokens, transcripts: s.transcripts, skipped_lines: s.skipped_lines, generated: s.generated },
    by_stage: s.by_stage, by_agent: s.by_agent, by_model: s.by_model, coverage: s.coverage,
  });
  for (const key of ['verdicts', 'history', 'agents', 'events', 'artifacts', 'gates']) assert.ok(key in body, key);
  assert.equal(body.agents.length, 2);
});

test('B-63 artifacts unchanged and cost files fetchable', async (t) => {
  const fx = fxBasic(t);
  withGates(fx, fx.id);
  for (const rel of ['arch/ARCHITECTURE.md', 'spec/SPEC.md', 'logs/x.log']) {
    fs.mkdirSync(path.dirname(runPath(fx.root, fx.id, rel)), { recursive: true });
    fs.writeFileSync(runPath(fx.root, fx.id, rel), 'x');
  }
  const before = detail(fx.root, fx.id).artifacts;
  refreshCost(fx.root, fx.id, { claudeDir: fx.claudeDir });
  const after = detail(fx.root, fx.id).artifacts;
  assert.deepEqual(after, before);
  assert.ok(!after.some((f) => f.startsWith('cost/')));
  assert.ok(after.includes('spec/SPEC.md'));
  const get = await serve(t, fx.root);
  assert.equal((await get(`/api/runs/${fx.id}/artifact?path=cost/summary.json`)).status, 200);
  const files = fs.readdirSync(runPath(fx.root, fx.id, 'cost')).sort();
  assert.deepEqual(files, ['records.jsonl', 'state.json', 'summary.json']);
  assert.ok(files.every((f) => !f.endsWith('.md')));
});

test('B-64 API never parses transcripts or writes cost files', async (t) => {
  const fx = fxBasic(t);
  withGates(fx, fx.id);
  for (const f of [fx.main, fx.tri, fx.spec]) fs.chmodSync(f, 0o000);
  const get = await serve(t, fx.root);
  const list = await get('/api/runs');
  assert.equal(list.status, 200);
  assert.equal(list.body.runs[0].cost, null);
  const one = await get(`/api/runs/${fx.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.cost, null);
  assert.equal(fs.existsSync(runPath(fx.root, fx.id, 'cost')), false);
});

test('B-65 dashboard files are byte-identical', () => {
  const want = {
    'app.js': '0b35e7d5b6a8abeea97a0efbcda7c8a3ed3c3ba12009866127c49c184b9176a5',
    'index.html': 'a863f0c65d63ac4bd710c327e8d19d08f5a0fd8c80faad6b11a9dfe949a15b4f',
    'styles.css': '3f3b2510f2161ddedc655ff8b3e1eec08aa8722eee8c9ddd8898032880062746',
    'markdown.js': '2374e6e6d8ef1d0b8392160a959ad91afe20a4aa08a3a8a8b3853024e59dd637',
  };
  for (const dir of ['core/factoryctl/dashboard', 'dist/claude/dashboard', 'dist/antigravity/dashboard']) {
    for (const [name, hash] of Object.entries(want)) {
      const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, dir, name))).digest('hex');
      assert.equal(got, hash, `${dir}/${name}`);
    }
  }
});

test('B-66 init git-ignores the ledger once', (t) => {
  const root = tmp(t, 'cost-init-');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: root });
  const first = init.write(root, { purpose: 'x' });
  assert.ok(first.created.includes('.gitignore'));
  const lines = read(path.join(root, '.gitignore')).split('\n');
  assert.ok(lines.includes('.factory/ledger.jsonl'));
  assert.ok(lines.includes('.factory/runs/'));
  const before = read(path.join(root, '.gitignore'));
  const second = init.write(root, { purpose: 'x' });
  assert.deepEqual([second.created, second.updated, second.proposed], [[], [], []]);
  assert.equal(read(path.join(root, '.gitignore')), before);
});

test('B-67 doctor prints price-table problems', (t) => {
  const doctor = (fx) => {
    const r = spawnSync(process.execPath, [BIN, 'doctor'], { cwd: fx.root, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: fx.claudeDir } });
    return { code: r.status, lines: r.stdout.split('\n') };
  };
  const clean = setup(t);
  const ok = doctor(clean);
  assert.ok(ok.lines.includes('ok    price table: prices as of 2026-11-03'), ok.lines.join('\n'));
  const bad = setup(t, 'pricing:\n  models:\n    claude-sonnet-5-5: { input: "x" }\n');
  const warn = doctor(bad);
  assert.ok(warn.lines.includes('warn  price table: pricing.models.claude-sonnet-5-5.input: must be a non-negative number (got "x")'), warn.lines.join('\n'));
  assert.equal(warn.code, ok.code);
});

test('B-68 docs mention pricing, cost and ledger', () => {
  const config = read(path.join(REPO, 'docs/CONFIG.md'));
  for (const re of [/pricing\.models\.<id>\.<kind>/, /per million tokens/, /cache_write_5m/, /cache_write_1h/, /field by field/, /fast/, /100000/, /doctor/, /report/]) assert.match(config, re);
  const arch = read(path.join(REPO, 'docs/ARCHITECTURE.md'));
  for (const re of [/cost\//, /\.factory\/ledger\.jsonl/, /## Cost/, /incremental/, /per machine/]) assert.match(arch, re);
});

test('B-69 dist bundles contain the cost code', () => {
  for (const target of ['claude', 'antigravity']) {
    const bundle = read(path.join(REPO, 'dist', target, 'bin', 'factoryctl.mjs'));
    for (const needle of ['claude-haiku-5-5', 'ledger.jsonl', 'refresh.lock', 'price table']) assert.ok(bundle.includes(needle), `${target}: ${needle}`);
  }
});
