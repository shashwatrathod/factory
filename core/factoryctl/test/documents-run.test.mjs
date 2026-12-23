import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { endStage, loadRun, newRun, nextAction, readGate, requestGate, startStage } from '../lib/run.mjs';
import { buildBoard } from '../lib/board.mjs';
import { addRun, runPath, setup } from './cost-fixtures.mjs';
import { api, boot, put, repo, run } from './documents-fixtures.mjs';

const DIST = fileURLToPath(new URL('../../../dist/', import.meta.url));
const FORMATS = ['markdown', 'markdown+html', 'html'];
const ARCH = { markdown: 'arch/ARCHITECTURE.md', 'markdown+html': 'arch/ARCHITECTURE.md', html: 'arch/ARCHITECTURE.html' };

const rootFor = (t, format) => setup(t, `documents: { format: "${format}" }\n`).root;

/** A run whose stage `id` is under way, with `files` in its run folder. */
function underWay(root, id, files = {}) {
  const r = newRun(root, { task: 'x' });
  r.arch_needed = true;
  startStage(root, r, id);
  put(runPath(root, r.id), files);
  return r;
}

const end = (root, r, id) => endStage(root, loadRun(root, r.id), id, { status: 'ok' });

test('B-19 gate artifact per format', (t) => {
  for (const format of FORMATS) {
    const root = rootFor(t, format);
    const want = ARCH[format];
    const other = want.endsWith('.md') ? 'arch/ARCHITECTURE.html' : 'arch/ARCHITECTURE.md';
    const r = underWay(root, 'architect', { [other]: 'x' });
    assert.throws(() => end(root, r, 'architect'), (e) => e.exitCode === 2 && e.message === `cannot mark architect ok: arch_needed is true but ${want} does not exist`, format);
    assert.equal(loadRun(root, r.id).stages.find((s) => s.id === 'architect').status, 'running', format);
    assert.equal(readGate(root, r.id, 'architect'), null, format);
    put(runPath(root, r.id), { [want]: 'x' });
    end(root, r, 'architect');
    assert.equal(readGate(root, r.id, 'architect').artifact, want, format);
    assert.equal(requestGate(root, loadRun(root, r.id), 'architect').artifact, want, format);

    const s = underWay(root, 'spec', { 'spec/SPEC.html': 'x' });
    assert.throws(() => end(root, s, 'spec'), /spec\/SPEC\.md does not exist/, format);
    put(runPath(root, s.id), { 'spec/SPEC.md': 'x' });
    end(root, s, 'spec');
    assert.equal(requestGate(root, loadRun(root, s.id), 'spec').artifact, 'spec/SPEC.md', format);
  }
});

test('B-20 HTML does not block', (t) => {
  const both = rootFor(t, 'markdown+html');
  const r = underWay(both, 'architect', { 'arch/ARCHITECTURE.md': 'x' });
  end(both, r, 'architect');
  assert.equal(readGate(both, r.id, 'architect').artifact, 'arch/ARCHITECTURE.md');
  const older = underWay(both, 'architect', { 'arch/ARCHITECTURE.html': 'old', 'arch/ARCHITECTURE.md': 'new' });
  fs.utimesSync(runPath(both, older.id, 'arch/ARCHITECTURE.html'), new Date(0), new Date(0));
  end(both, older, 'architect');
  assert.equal(readGate(both, older.id, 'architect').status, 'pending');

  const html = rootFor(t, 'html');
  const s = underWay(html, 'spec', { 'spec/SPEC.md': 'x' });
  end(html, s, 'spec');
  assert.equal(loadRun(html, s.id).stages.find((x) => x.id === 'spec').status, 'gated');
  // The required HTML is checked by name: the Markdown does not stand in for it.
  const a = underWay(html, 'architect', { 'arch/ARCHITECTURE.md': 'x' });
  assert.throws(() => end(html, a, 'architect'), /ARCHITECTURE\.html does not exist/);
});

test('B-21 run next carries documents', (t) => {
  const outputs = {
    markdown: { architect: ['arch/ARCHITECTURE.md', 'arch/ADR.md'], spec: ['spec/SPEC.md'] },
    'markdown+html': { architect: ['arch/ARCHITECTURE.md', 'arch/ADR.md', 'arch/ARCHITECTURE.html', 'arch/ADR.html'], spec: ['spec/SPEC.md', 'spec/SPEC.html'] },
    html: { architect: ['arch/ARCHITECTURE.html', 'arch/ADR.md', 'arch/ADR.html'], spec: ['spec/SPEC.md', 'spec/SPEC.html'] },
  };
  const nextFor = (root, id) => {
    const r = newRun(root, { task: 'x' });
    r.arch_needed = true;
    for (const s of r.stages) { if (s.id === id) break; s.status = 'ok'; }
    const action = nextAction(root, r);
    assert.equal(action.stage, id);
    return action;
  };
  const sorted = (a) => [...a].sort();
  for (const format of FORMATS) {
    const root = setup(t, `documents: { format: "${format}", locations: [docs/arch] }\n`).root;
    for (const id of ['architect', 'spec']) {
      const { documents } = nextFor(root, id);
      assert.deepEqual([documents.format, documents.locations, sorted(documents.outputs)], [format, ['docs/arch'], sorted(outputs[format][id])], `${format} ${id}`);
    }
    for (const id of ['triage', 'implement']) assert.deepEqual(nextFor(root, id).documents, { format, locations: ['docs/arch'] }, `${format} ${id}`);
  }
  assert.deepEqual(nextFor(rootFor(t, 'html'), 'triage').documents, { format: 'html', locations: [] });
  for (const id of ['architect', 'spec', 'implement']) assert.ok(!('documents' in nextFor(setup(t).root, id)), id);
});

test('B-22 prompts use the settings', () => {
  for (const [target, prefix] of [['claude', ''], ['antigravity', 'factory-']]) {
    const read = (...p) => fs.readFileSync(path.join(DIST, target, ...p), 'utf8');
    const files = [
      ...['architect', 'spec', 'implement', 'verify', 'pr'].map((n) => ['skills', `${prefix}${n}`, 'SKILL.md']),
      ...['architect', 'specifier', 'implementer', 'verifier', 'critic'].map((n) => ['agents', `factory-${n}.md`]),
    ];
    for (const file of files) {
      const text = read(...file);
      for (const phrase of ['documents.outputs', 'documents.locations', 'HTML comment', '## Summary', 'relative links', 'start with `/`', 'browser storage', '`spec/SPEC.md` and `arch/ADR.md` stay in Markdown']) {
        assert.ok(text.includes(phrase), `${target}/${file.join('/')}: ${phrase}`);
      }
      assert.ok(!text.includes('{{'), file.join('/'));
    }
  }
});

test('B-23 status line from HTML', (t) => {
  const { root } = setup(t);
  const page = '<!--\n## Summary\n- From the **page**.\n- second\n-->\n<!doctype html><h1>x</h1>\n';
  const line = (files) => {
    const id = `r${Math.random().toString(36).slice(2, 8)}`;
    addRun(root, { id });
    put(runPath(root, id), { 'arch/decision.md': '## Summary\n- earlier\n', ...files });
    return buildBoard(root, { now: new Date() }).cards.find((c) => c.id === id).status_line;
  };
  assert.deepEqual(line({ 'arch/ARCHITECTURE.html': page }), { text: 'From the page.', from: 'arch/ARCHITECTURE.html' });
  assert.deepEqual(line({ 'arch/ARCHITECTURE.html': `<!doctype html>\n${page}` }), { text: 'From the page.', from: 'arch/ARCHITECTURE.html' });
  assert.deepEqual(line({ 'arch/ARCHITECTURE.html': page, 'arch/ARCHITECTURE.md': '## Summary\n- From the Markdown.\n' }), { text: 'From the Markdown.', from: 'arch/ARCHITECTURE.md' });
  assert.equal(line({ 'arch/ARCHITECTURE.html': '<h1>x</h1>\n<!--\n## Summary\n- late\n-->' }), null);
});

test('B-30 run detail reports the format', async (t) => {
  const { root } = repo(t, 'documents: { format: html }\n');
  run(root, 'run-a');
  const port = await boot(t, root);
  const format = async () => (await api(port, '/api/runs/run-a')).body.documents.format;
  assert.equal(await format(), 'html');
  put(root, { '.factory/factory.yaml': 'tier: nonsense\ndocuments: { format: html }\n' });
  assert.equal(await format(), 'markdown');
});
