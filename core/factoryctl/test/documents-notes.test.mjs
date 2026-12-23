import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDrawer, renderDrawer, newUi } from '../dashboard/drawer.js';
import { runPath } from './cost-fixtures.mjs';
import { api, boot, put, repo, run, runDetail } from './documents-fixtures.mjs';

const MISSING = 'No HTML version of this document; showing the Markdown.';
const OLDER = 'The HTML version is older than the Markdown; showing the Markdown.';
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const page = (name, v = 1) => `/page/p/r1/key/${name}?v=${v}`;

const detail = (over = {}) => ({
  id: 'r1', task: 'x', status: 'running', stages: [], gates: [], verdicts: [], history: [], events: [], cost: null, artifacts: ['arch/ARCHITECTURE.md'], pages: {}, outdated: [],
  versions: {}, documents: { format: 'markdown+html' }, repository: { files: [], pages: {}, truncated: false }, board: { card: {}, rounds: [], agents: [], economics: {} }, ...over,
});
const docs = (d, ui = {}) => renderDrawer(d, { ...newUi({ tab: 'documents' }), ...ui });

test('B-24 missing and older HTML notes', async (t) => {
  for (const format of ['markdown+html', 'html']) {
    for (const name of ['arch/ARCHITECTURE.md', 'arch/ADR.md', 'spec/SPEC.md']) {
      assert.ok(docs(detail({ artifacts: [name], documents: { format } })).includes(MISSING), `${format} ${name}`);
    }
  }
  assert.ok(!docs(detail({ documents: { format: 'markdown' } })).includes(MISSING));
  assert.ok(!docs(detail({ artifacts: ['arch/decision.md'] })).includes(MISSING));
  assert.ok(!docs(detail({ artifacts: [], repository: { files: ['arch/ADR.md'], pages: {}, truncated: false } }), { files: ['repo:arch/ADR.md'] }).includes(MISSING));
  assert.ok(!docs(detail({ pages: { 'arch/ARCHITECTURE.html': page('a.html') } })).includes(MISSING));

  const older = detail({ documents: { format: 'markdown' }, pages: { 'arch/ARCHITECTURE.html': page('a.html') }, outdated: ['arch/ARCHITECTURE.md'] });
  const first = docs(older);
  assert.ok(first.includes(OLDER) && !first.includes('<iframe') && first.includes('data-view="html"'));
  const chosen = docs(older, { view: { 'arch/ARCHITECTURE.md': 'html' } });
  assert.ok(chosen.includes('<iframe') && !chosen.includes(OLDER));

  // A page that is already on screen is not swapped out when the Markdown moves on.
  const ui = newUi({ tab: 'documents' });
  const current = detail({ pages: older.pages });
  assert.ok(renderDrawer(current, ui).includes('<iframe'));
  assert.ok(renderDrawer(older, ui).includes('<iframe'));

  // The server says which pages are older; equal times are not.
  const { root } = repo(t);
  run(root, 'run-a', { 'arch/ARCHITECTURE.md': 'm', 'arch/ARCHITECTURE.html': 'h', 'spec/SPEC.md': 'm', 'spec/SPEC.html': 'h' });
  const time = (rel, s) => fs.utimesSync(runPath(root, 'run-a', rel), s, s);
  time('arch/ARCHITECTURE.html', 1000);
  time('arch/ARCHITECTURE.md', 2000);
  time('spec/SPEC.html', 1000);
  time('spec/SPEC.md', 1000);
  const port = await boot(t, root);
  assert.deepEqual((await runDetail(port, 'run-a')).outdated, ['arch/ARCHITECTURE.md']);
});

test('B-24 the gate document in HTML format is picked beside a left-over Markdown', () => {
  const d = detail({
    status: 'awaiting_human', documents: { format: 'html' }, artifacts: ['arch/ARCHITECTURE.md', 'arch/ADR.md'], pages: { 'arch/ARCHITECTURE.html': page('a.html') },
    gates: [{ name: 'architect', status: 'pending', artifact: 'arch/ARCHITECTURE.html', requested: 't1' }],
  });
  const html = docs(d, { files: ['arch/ADR.md'] });
  assert.match(html, /class="tab on" data-files="\[&quot;arch\/ARCHITECTURE\.md&quot;\]"/);
  assert.ok(html.includes('<iframe'));
});

test('B-17 an HTML-only document stays when its Markdown appears', async () => {
  const el = { innerHTML: '', className: '', scrollTop: 0, hidden: true, focus() {} };
  const drawer = createDrawer({ apiBase: '/api', el, loadMarkdown: async () => (x) => x, api: async () => '# md' });
  drawer.open('r1', { tab: 'documents' });
  const pages = { 'spec/SPEC.html': page('s.html') };
  drawer.show(detail({ artifacts: ['arch/ARCHITECTURE.md'], pages }));
  drawer.click({ files: JSON.stringify(['spec/SPEC.html']) });
  assert.ok(el.innerHTML.includes('src="/page/p/r1/key/s.html?v=1"'));
  drawer.show(detail({ artifacts: ['arch/ARCHITECTURE.md', 'spec/SPEC.md'], pages, outdated: ['spec/SPEC.md'] }));
  await flush();
  assert.ok(el.innerHTML.includes('src="/page/p/r1/key/s.html?v=1"'), 'still the page');
  assert.match(el.innerHTML, /class="tab on" data-files="\[&quot;spec\/SPEC\.md&quot;\]"/);
});

test('B-11 a page that vanishes while detail is read does not fail it', async (t) => {
  const { root } = repo(t);
  run(root, 'run-a', { 'arch/ARCHITECTURE.html': 'a' });
  const port = await boot(t, root);
  const real = fs.statSync;
  let seen = 0;
  t.mock.method(fs, 'statSync', (p, ...rest) => {
    if (String(p).endsWith('ARCHITECTURE.html') && ++seen > 1) throw Object.assign(new Error('gone'), { code: 'ENOENT' });
    return real(p, ...rest);
  });
  const res = await api(port, '/api/runs/run-a');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.pages, {});
  put(root, {});
});
