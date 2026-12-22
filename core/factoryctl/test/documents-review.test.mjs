import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, boot, pageBase, put, raw, repo, run, runDetail } from './documents-fixtures.mjs';

test('B-14 the key is not logged however it is split', async (t) => {
  const { root } = repo(t);
  run(root, 'run-a', { 'arch/ARCHITECTURE.html': 'a' });
  const port = await boot(t, root);
  const base = pageBase((await runDetail(port, 'run-a')).pages['arch/ARCHITECTURE.html']);
  const key = base.split('/')[4];
  const [a, b] = [key.slice(0, 10), key.slice(10)];
  const log = t.mock.method(console, 'error', () => {});
  const paths = [
    `x/${a}%0A${b}`, // split by a control character
    `x/${a}%E2%80%8B${b}`, // by an invisible one
    `x/${a}%0A${b}%zz`, // in a segment that does not decode
    `x/${a}${key}${b}`, // removing the inner copy joins the outer halves
  ];
  for (const p of paths) assert.equal((await raw(port, base + p)).status, 404, p);
  assert.deepEqual(log.mock.calls.map((c) => c.arguments.join(' ')), ['page refused: x/', 'page refused: x/', 'page refused: x/%zz', 'page refused: x/']);
});

test('B-12 repository documents are sorted by full path', async (t) => {
  const { root } = repo(t, 'documents: { locations: [docs] }\n');
  run(root, 'run-a');
  put(root, { 'docs/a.md': '', 'docs/a-b.md': '', 'docs/a.html': '', 'docs/a-b.html': '' });
  const port = await boot(t, root);
  const { repository } = (await api(port, '/api/runs/run-a')).body;
  assert.deepEqual(repository.files, ['docs/a-b.md', 'docs/a.md']);
  assert.deepEqual(Object.keys(repository.pages), ['docs/a-b.html', 'docs/a.html']);
});
