import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decideGate, endStage, loadRun,newRun, nextAction, readGate, requestGate, startStage } from '../lib/run.mjs';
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
    // In `html` format a left-over Markdown design is refused, so it goes first.
    if (format === 'html') fs.rmSync(runPath(root, r.id, other));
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

const LEFT_OVER = /arch\/ARCHITECTURE\.md also exists, but documents\.format is html.*into arch\/ARCHITECTURE\.html, then delete arch\/ARCHITECTURE\.md/;
const setFormat = (root, format) => put(root, { '.factory/factory.yaml': `tier: greenfield\ndocuments: { format: "${format}" }\n` });
const BOTH = { 'arch/ARCHITECTURE.md': '## Summary\n- Old.\n', 'arch/ARCHITECTURE.html': '<!--\n## Summary\n- New.\n-->\n' };
const line = (root, id) => buildBoard(root, { now: new Date() }).cards.find((c) => c.id === id).status_line;

test('B-19 a left-over Markdown design is refused in html format, also after a format change mid-run', (t) => {
  const root = rootFor(t, 'markdown+html');
  const r = underWay(root, 'architect', BOTH);
  setFormat(root, 'html');
  assert.throws(() => end(root, r, 'architect'), (e) => e.exitCode === 2 && e.message.startsWith('cannot mark architect ok: ') && LEFT_OVER.test(e.message));
  assert.throws(() => requestGate(root, loadRun(root, r.id), 'architect'), LEFT_OVER);
  assert.throws(() => requestGate(root, loadRun(root, r.id), 'architect', 'arch/ARCHITECTURE.md'), LEFT_OVER);
  assert.equal(readGate(root, r.id, 'architect'), null);
  assert.equal(loadRun(root, r.id).stages.find((s) => s.id === 'architect').status, 'running');
  fs.rmSync(runPath(root, r.id, 'arch/ARCHITECTURE.md'));
  end(root, r, 'architect');
  assert.equal(readGate(root, r.id, 'architect').artifact, 'arch/ARCHITECTURE.html');
});

test('B-21 the approved design is named to later stages, whatever the format says now', (t) => {
  for (const [before, after, want] of [['markdown', 'html', 'arch/ARCHITECTURE.md'], ['markdown+html', 'html', 'arch/ARCHITECTURE.md'], ['html', 'markdown', 'arch/ARCHITECTURE.html']]) {
    const root = rootFor(t, before);
    const r = underWay(root, 'architect', { [ARCH[before]]: 'x' });
    end(root, r, 'architect');
    decideGate(root, r.id, 'architect', 'approve');
    setFormat(root, after);
    put(runPath(root, r.id), BOTH);
    const later = loadRun(root, r.id);
    for (const s of later.stages) { if (s.id === 'architect') break; s.status = 'ok'; }
    const action = nextAction(root, later);
    assert.equal(action.stage, 'spec');
    assert.equal(action.documents.design, want, `${before} then ${after}`);
  }
});

test('B-23 an old Markdown is not summarised in html format', (t) => {
  const { root } = setup(t);
  addRun(root, { id: 'left' });
  put(runPath(root, 'left'), { 'arch/decision.md': '## Summary\n- earlier\n', 'arch/ARCHITECTURE.md': BOTH['arch/ARCHITECTURE.md'] });
  assert.equal(line(root, 'left').from, 'arch/ARCHITECTURE.md');
  setFormat(root, 'html');
  assert.equal(line(root, 'left').from, 'arch/decision.md');
  put(runPath(root, 'left'), BOTH);
  assert.deepEqual(line(root, 'left'), { text: 'New.', from: 'arch/ARCHITECTURE.html' });
  // Approved as Markdown before the change: it is the design, not a left-over.
  put(runPath(root, 'left'), { 'gates/approval-architect.json': JSON.stringify({ name: 'architect', status: 'approved', artifact: 'arch/ARCHITECTURE.md' }) });
  assert.equal(line(root, 'left').from, 'arch/ARCHITECTURE.md');
});

test('B-22 the HTML is the design in html format', () => {
  for (const [target, prefix] of [['claude', ''], ['antigravity', 'factory-']]) {
    for (const file of [['skills', `${prefix}architect`, 'SKILL.md'], ['skills', `${prefix}spec`, 'SKILL.md'], ['agents', 'factory-specifier.md'], ['agents', 'factory-architect.md'], ['agents', 'factory-implementer.md']]) {
      const text = fs.readFileSync(path.join(DIST, target, ...file), 'utf8');
      assert.match(text, /`arch\/ARCHITECTURE\.html` is the design, even if an `arch\/ARCHITECTURE\.md` exists/, file.join('/'));
      assert.match(text, /`documents\.design`/, file.join('/'));
      assert.ok(!text.includes('`arch/ARCHITECTURE.md` when present') && !text.includes('when\n  there is no Markdown'), file.join('/'));
      if (file.at(-1) === 'factory-architect.md') assert.ok(!text.includes('Write `arch/ARCHITECTURE.md`') && !text.includes('feedback to `ARCHITECTURE.md`'));
    }
  }
});

test('B-12 duplicate and nested locations are walked once', async (t) => {
  const bulk = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`docs/sub/f${i}.txt`, '']));
  for (const locations of ['[docs, docs, more]', '[docs/sub, docs, docs/sub, more]', '[docs, docs/sub, more]']) {
    const { root } = repo(t, `documents: { locations: ${locations} }\n`);
    run(root, 'run-a');
    put(root, { ...bulk, 'docs/a.md': 'a', 'docs/sub/b.md': 'b', 'more/z.md': 'z' });
    const port = await boot(t, root);
    const { repository } = (await api(port, '/api/runs/run-a')).body;
    assert.deepEqual([repository.files, repository.truncated], [['docs/a.md', 'docs/sub/b.md', 'more/z.md'], false], locations);
  }
});

test('B-12 a node_modules folder under a location is listed like any other', async (t) => {
  const { root } = repo(t, 'documents: { locations: [docs] }\n');
  run(root, 'run-a');
  put(root, { 'docs/node_modules/pkg/readme.md': 'b' });
  const port = await boot(t, root);
  assert.deepEqual((await api(port, '/api/runs/run-a')).body.repository.files, ['docs/node_modules/pkg/readme.md']);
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
