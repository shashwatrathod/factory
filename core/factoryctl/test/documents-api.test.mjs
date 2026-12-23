import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadRun, readGate, requestGate } from '../lib/run.mjs';
import { runPath } from './cost-fixtures.mjs';
import { TOKEN, api, boot, pageBase, put, raw, repo, run, runDetail } from './documents-fixtures.mjs';

const CHANGED = 'the document changed since you opened it; reload and read it again';

async function gated(t, files = { 'arch/ARCHITECTURE.md': '# a', 'arch/ARCHITECTURE.html': 'a' }) {
  const { root } = repo(t);
  run(root, 'run-a', files);
  requestGate(root, loadRun(root, 'run-a'), 'architect');
  const port = await boot(t, root);
  const post = (body, p = '/api/gates/run-a/architect') => api(port, p, { method: 'POST', body: JSON.stringify(body) });
  const version = async () => (await runDetail(port, 'run-a')).versions.architect;
  const status = () => readGate(root, 'run-a', 'architect').status;
  const events = () => fs.readFileSync(runPath(root, 'run-a', 'events.jsonl'), 'utf8');
  return { root, port, post, version, status, events };
}

test('B-11 detail lists pages', async (t) => {
  const { root } = repo(t);
  run(root, 'run-a', { 'arch/ARCHITECTURE.md': '# a', 'arch/ARCHITECTURE.html': 'a', 'spec/SPEC.md': '# s' });
  run(root, 'run-b', { 'spec/SPEC.md': '# s' });
  const port = await boot(t, root);
  const first = await runDetail(port, 'run-a');
  assert.deepEqual(first.documents, { format: 'markdown' });
  assert.deepEqual(Object.keys(first.pages), ['arch/ARCHITECTURE.html']);
  assert.match(first.pages['arch/ARCHITECTURE.html'], /^\/page\/[^/]+\/run-a\/[^/]+\/\.factory\/runs\/run-a\/arch\/ARCHITECTURE\.html\?v=.+/);
  assert.ok(first.artifacts.includes('arch/ARCHITECTURE.md') && !first.artifacts.some((f) => f.endsWith('.html')));
  assert.deepEqual(first.versions, {});
  put(runPath(root, 'run-a'), { 'arch/ARCHITECTURE.html': 'changed' });
  assert.notEqual((await runDetail(port, 'run-a')).pages['arch/ARCHITECTURE.html'], first.pages['arch/ARCHITECTURE.html']);
  assert.deepEqual((await runDetail(port, 'run-b')).pages, {});
});

test('B-12 repository documents', async (t) => {
  const { root } = repo(t, 'documents: { locations: [docs, docs/arch, ./docs/, missing], assets: [docs] }\n');
  run(root, 'run-a');
  put(root, { 'docs/b.md': '', 'docs/arch/a.md': '', 'docs/arch/a.html': '', 'docs/arch/only.html': '', 'docs/.h/x.md': '', 'docs/.x.md': '', 'docs/n.txt': '', 'other/o.md': '' });
  const port = await boot(t, root);
  const some = (await runDetail(port, 'run-a')).repository;
  assert.deepEqual(some.files, ['docs/arch/a.md', 'docs/b.md']);
  assert.deepEqual(Object.keys(some.pages), ['docs/arch/a.html', 'docs/arch/only.html']);
  assert.equal(some.truncated, false);
  // 197 more and the three above make exactly 200 documents.
  const many = Object.fromEntries(Array.from({ length: 197 }, (_, i) => [`docs/m${String(i).padStart(3, '0')}.md`, '']));
  put(root, many);
  const full = (await runDetail(port, 'run-a')).repository;
  assert.equal(full.files.length, 199);
  assert.equal(full.truncated, false);
  put(root, { 'docs/zz.md': '' });
  const over = (await runDetail(port, 'run-a')).repository;
  assert.equal(over.truncated, true);
  assert.ok(!over.files.includes('docs/zz.md') && over.files.length === 199);
});

test('B-13 repository markdown', async (t) => {
  const { root, id } = repo(t, 'documents: { locations: [docs/arch], assets: [site] }\n');
  run(root, 'run-a');
  put(root, { 'docs/arch/a.md': '# hi', 'docs/arch/a.html': 'x', 'docs/arch/.h.md': 'x', 'site/s.md': 'x', 'README.md': 'x' });
  const port = await boot(t, root);
  const url = (doc) => `/api/p/${id}/runs/run-a/artifact?doc=${encodeURIComponent(doc)}`;
  const ok = await api(port, url('docs/arch/a.md'));
  assert.deepEqual([ok.status, ok.text, ok.headers['content-type']], [200, '# hi', 'text/plain; charset=utf-8']);
  for (const doc of ['docs/arch/a.html', 'docs/arch/.h.md', 'site/s.md', 'README.md', 'docs/arch/../../README.md', 'docs/arch/no.md', '.factory/runs/run-a/run.json', '', '/etc/hosts']) {
    const res = await api(port, url(doc));
    assert.deepEqual([res.status, res.text], [404, '{"error":"not found"}'], doc);
  }
  assert.equal((await raw(port, url('docs/arch/a.md'))).status, 401);
});

test('B-25 approvals need the header', async (t) => {
  const s = await gated(t);
  const body = '{"decision":"approve"}';
  for (const p of [`/api/gates/run-a/architect?t=${TOKEN}`, '/api/gates/run-a/architect']) {
    const res = await raw(s.port, p, { method: 'POST', body });
    assert.deepEqual([res.status, res.text], [401, '{"error":"missing or wrong token"}'], p);
  }
  assert.equal(s.status(), 'pending');
  assert.equal((await raw(s.port, `/api/runs/run-a?t=${TOKEN}`)).status, 200);
  assert.equal((await s.post({ decision: 'approve' })).status, 200);
});

test('B-26 current version is accepted', async (t) => {
  const s = await gated(t);
  const version = await s.version();
  assert.equal(typeof version, 'string');
  const res = await s.post({ decision: 'approve', version });
  assert.equal(res.status, 200);
  assert.equal(s.status(), 'approved');
  assert.deepEqual((await runDetail(s.port, 'run-a')).versions, {});
  assert.equal((await s.post({ decision: 'approve', version })).body.error, 'gate "architect" was already approved');
});

test('B-27 changed document is refused', async (t) => {
  const edits = {
    'document edited': (dir) => put(dir, { 'arch/ARCHITECTURE.md': '# b' }),
    'html edited': (dir) => put(dir, { 'arch/ARCHITECTURE.html': 'b' }),
    'html deleted': (dir) => fs.rmSync(path.join(dir, 'arch/ARCHITECTURE.html')),
    'document deleted': (dir) => fs.rmSync(path.join(dir, 'arch/ARCHITECTURE.md')),
  };
  for (const [name, edit] of Object.entries(edits)) {
    const s = await gated(t);
    const version = await s.version();
    edit(runPath(s.root, 'run-a'));
    for (const decision of ['approve', 'reject']) {
      const res = await s.post({ decision, comment: 'c', version });
      assert.deepEqual([res.status, res.body], [409, { error: CHANGED }], `${name} ${decision}`);
    }
    assert.equal((await s.post({ decision: 'reject', version })).body.error, 'comment required', name);
    assert.equal(s.status(), 'pending', name);
    assert.ok(!s.events().includes('gate.decided'), name);
  }
  const s = await gated(t, { 'arch/ARCHITECTURE.md': '# a' });
  const version = await s.version();
  put(runPath(s.root, 'run-a'), { 'arch/ARCHITECTURE.html': 'new' });
  assert.equal((await s.post({ decision: 'approve', version })).status, 409, 'html created');
  const now = await s.version();
  put(runPath(s.root, 'run-a'), { 'arch/style.css': 'x', 'arch/ADR.md': 'x', 'spec/SPEC.md': 'x' });
  assert.equal((await s.post({ decision: 'approve', version: now })).status, 200);
});

test('B-30 invalid config', async (t) => {
  const { root } = repo(t, 'documents: { locations: [docs], assets: [site] }\n');
  run(root, 'run-a', { 'arch/ARCHITECTURE.html': 'a' });
  put(root, { 'docs/a.md': 'x', 'site/a.css': 'x' });
  const port = await boot(t, root);
  const before = await runDetail(port, 'run-a');
  const base = pageBase(before.pages['arch/ARCHITECTURE.html']);
  assert.equal((await raw(port, `${base}site/a.css`)).status, 200);
  put(root, { '.factory/factory.yaml': 'tier: nonsense\ndocuments: { locations: [docs], assets: [site] }\n' });
  const res = await api(port, '/api/runs/run-a');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.documents, { format: 'markdown' });
  assert.deepEqual(res.body.repository, { files: [], pages: {}, truncated: false });
  assert.equal((await raw(port, res.body.pages['arch/ARCHITECTURE.html'])).status, 200);
  for (const p of ['site/a.css', 'docs/a.md']) assert.equal((await raw(port, base + p)).status, 404, p);
});
