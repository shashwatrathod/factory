import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrawer, renderDrawer, newUi } from '../dashboard/drawer.js';
import { decide } from '../dashboard/board.js';

const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const count = (html, re) => (html.match(re) || []).length;
const SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads';
const MD = 'arch/ARCHITECTURE.md';
const HTML = 'arch/ARCHITECTURE.html';
const url = (v, file = HTML) => `/page/p/r1/key/.factory/runs/r1/${file}?v=${v}`;

const detail = (over = {}) => {
  const d = {
    id: 'r1', task: 'Fix it', status: 'awaiting_human', stages: [], verdicts: [], history: [], events: [], cost: null,
    gates: [{ name: 'architect', status: 'pending', artifact: MD, requested: 't1' }],
    artifacts: [MD], pages: { [HTML]: url(1) }, versions: { architect: 'v1' }, documents: { format: 'markdown' }, repository: { files: [], pages: {}, truncated: false },
    board: { card: { id: 'r1', title: 'Fix it', state: 'waiting', needs: { kind: 'gate', gate: 'architect', artifact: MD } }, rounds: [], agents: [], economics: {} },
    ...over,
  };
  return d;
};
const docs = (d, ui = {}) => renderDrawer(d, { ...newUi({ tab: 'documents' }), ...ui });

/** Enough of the DOM for the drawer: elements keep their identity, and `html` reads what is shown. */
function fakeDom() {
  const made = [];
  const doc = { activeElement: null };
  doc.createElement = (tag) => {
    let text = '';
    const el = {
      tagName: tag.toUpperCase(), ownerDocument: doc, attrs: {}, children: [], className: '', scrollTop: 0, hidden: false, dataset: {},
      get innerHTML() { return text; },
      set innerHTML(v) { text = v; el.children = []; },
      setAttribute(k, v) { el.attrs[k] = String(v); },
      append(...nodes) { el.children.push(...nodes); },
      replaceChildren(...nodes) { text = ''; el.children = nodes; },
      contains: () => false, querySelectorAll: () => [], focus() {},
    };
    made.push(el);
    return el;
  };
  const html = (el) => (el.children.length ? el.children.map(html).join('') : el.tagName === 'IFRAME' ? `<iframe src="${el.attrs.src}">` : el.innerHTML);
  const frames = () => made.filter((e) => e.tagName === 'IFRAME');
  return { el: doc.createElement('aside'), html, frames };
}

function mounted({ texts = () => '# Spec', markdown = (t) => `<p>${t}</p>`, hold = () => false } = {}) {
  const dom = fakeDom();
  const calls = [];
  const drawer = createDrawer({ apiBase: '/api', el: dom.el, hold, loadMarkdown: async () => markdown, api: async (p) => { calls.push(p); return texts(p); } });
  drawer.open('r1', { tab: 'documents' });
  const show = async (d) => { drawer.show(d); await flush(); };
  return { drawer, show, calls, ...dom, text: () => dom.html(dom.el) };
}

test('B-15 drawer shows the HTML in a sealed frame', async () => {
  const d = detail();
  const html = docs(d);
  assert.match(html, new RegExp(`<iframe sandbox="${SANDBOX}" title="ARCHITECTURE.html" src="${url(1).replace(/[.?]/g, '\\$&')}"></iframe>`));
  assert.ok(!/allow-same-origin|allow-top-navigation/.test(html));
  assert.match(html, /<div class="framebox"><small>ARCHITECTURE\.html<\/small><iframe/);
  assert.match(html, />HTML<\/button>/);
  assert.match(html, />Markdown<\/button>/);
  assert.match(html, /<a [^>]*href="\/page\/[^"]*" target="_blank" rel="noopener"[^>]*>Open in new tab<\/a>/);
  assert.equal(count(html, /data-files=/g), 1, 'the pair is listed once');
  assert.ok(html.indexOf('</iframe>') < html.indexOf('data-act="approve"') && html.includes('data-act="reject"'));

  const alone = docs(detail({ artifacts: [], gates: [] }));
  assert.ok(alone.includes('<iframe') && !alone.includes('data-view='));
  assert.equal(count(alone, /data-files=/g), 1);

  const bad = 'arch/"><img>.html';
  const evil = docs(detail({ artifacts: [], gates: [], pages: { [bad]: '/page/"><script>' } }));
  assert.ok(!evil.includes('<img') && !evil.includes('<script'));

  const m = mounted();
  await m.show(d);
  assert.equal(m.frames().length, 1);
  assert.deepEqual(m.frames()[0].attrs, { sandbox: SANDBOX, title: 'ARCHITECTURE.html', src: url(1) });
  assert.deepEqual(m.calls, [], 'the Markdown is not fetched while the page is shown');
  m.drawer.click({ view: 'md' });
  await flush();
  assert.ok(!m.text().includes('<iframe') && m.text().includes('<p># Spec</p>'));
});

test('B-16 markdown only is unchanged and repository group', async () => {
  const plain = docs(detail({ pages: {} }), { texts: { [MD]: { text: 'x' } }, markdown: null });
  assert.ok(!/iframe|data-view|data-reload|Open in new tab|Repository|HTML/.test(plain.replace(/ARCHITECTURE/g, '')), plain);
  const repository = { files: ['docs/a.md', 'spec/SPEC.md'], pages: { 'docs/a.html': '/page/a', 'docs/only.html': '/page/o' }, truncated: true };
  const html = docs(detail({ repository }));
  assert.match(html, /<details class="repo"><summary data-sec="repo">Repository<\/summary>/);
  assert.equal(count(html, /data-files="\[&quot;repo:/g), 3, 'a pair once');
  assert.ok(html.includes('Showing the first 200 documents.'));
  assert.ok(!docs(detail({ repository: { ...repository, truncated: false } })).includes('Showing the first'));
  assert.match(docs(detail({ repository }), { sec: { repo: true } }), /<details class="repo" open>/);

  const m = mounted();
  await m.show(detail({ pages: {}, repository }));
  assert.ok(m.text().includes('Repository') && !m.frames().length);
  m.drawer.click({ files: JSON.stringify(['repo:spec/SPEC.md']) });
  await flush();
  assert.equal(m.calls.at(-1), '/api/runs/r1/artifact?doc=spec%2FSPEC.md');
});

test('B-17 live updates keep the frame', async () => {
  const two = { artifacts: [MD, 'spec/SPEC.md'], pages: { [HTML]: url(1), 'spec/SPEC.html': url(1, 'spec/SPEC.html') } };
  const m = mounted();
  await m.show(detail(two));
  const [frame] = m.frames();
  const box = m.el.children[1];
  await m.show(detail({ ...two, task: 'A new task text' }));
  assert.equal(m.el.children[1], box);
  assert.deepEqual(m.frames(), [frame]);
  assert.ok(m.text().includes('A new task text') && !m.text().includes('This file changed.'));

  await m.show(detail({ ...two, pages: { ...two.pages, [HTML]: url(2) } }));
  assert.equal(m.el.children[1], box);
  assert.equal(frame.attrs.src, url(1));
  assert.ok(m.text().includes('This file changed.') && m.text().includes('data-reload="1">Reload</button>'));

  m.drawer.click({ reload: '1' });
  assert.equal(m.frames().at(-1).attrs.src, url(2));
  assert.ok(!m.text().includes('This file changed.'));

  const before = m.frames().length;
  m.drawer.click({ files: JSON.stringify(['spec/SPEC.md']) });
  assert.equal(m.frames().length, before + 1);
  assert.equal(m.frames().at(-1).attrs.src, url(1, 'spec/SPEC.html'));
});

test('B-28 drawer sends the version it showed', async () => {
  const next = detail({ pages: { [HTML]: url(2) }, versions: { architect: 'v2' } });
  const m = mounted();
  assert.equal(m.drawer.version('r1', 'architect'), undefined);
  await m.show(detail());
  assert.equal(m.drawer.version('r1', 'architect'), 'v1');
  await m.show(next);
  assert.equal(m.drawer.version('r1', 'architect'), 'v1', 'the frame awaits Reload');
  m.drawer.click({ tab: 'gates' });
  assert.equal(m.drawer.version('r1', 'architect'), 'v1', 'remembered');
  m.drawer.click({ tab: 'documents' });
  assert.equal(m.drawer.version('r1', 'architect'), 'v2', 'loaded again');

  // Only the Markdown changed: the page on screen is the same, so the old version stands until a Reload.
  await m.show(detail({ pages: { [HTML]: url(2) }, versions: { architect: 'v3' } }));
  assert.equal(m.drawer.version('r1', 'architect'), 'v2');
  m.drawer.click({ reload: '1' });
  assert.equal(m.drawer.version('r1', 'architect'), 'v3');

  // Markdown on screen: a held repaint and a fetch in flight keep the old version.
  let text = 'one';
  let held = false;
  let release;
  const md = mounted({ texts: () => (release === null ? new Promise((r) => { release = r; }) : text), hold: () => held });
  await md.show(detail({ pages: {} }));
  assert.equal(md.drawer.version('r1', 'architect'), 'v1');
  [held, text] = [true, 'two'];
  await md.show(detail({ pages: {}, versions: { architect: 'v2' } }));
  assert.equal(md.drawer.version('r1', 'architect'), 'v1', 'held while typing');
  held = false;
  md.drawer.resume();
  assert.equal(md.drawer.version('r1', 'architect'), 'v2');
  release = null;
  await md.show(detail({ pages: {}, versions: { architect: 'v3' } }));
  assert.equal(md.drawer.version('r1', 'architect'), 'v2', 'in flight');
  release('three');
  await flush();
  assert.equal(md.drawer.version('r1', 'architect'), 'v3');

  const hidden = mounted();
  hidden.drawer.click({ tab: 'gates' });
  await hidden.show(detail());
  assert.equal(hidden.drawer.version('r1', 'architect'), undefined, 'never shown');

  const bodies = [];
  const drafts = { 'r1/architect': 'my comment' };
  const refusals = [];
  const send = (version) => decide({
    apiBase: '/api', run: 'r1', gate: 'architect', decision: 'reject', drafts, version, banner: () => {}, refetch: () => {}, refused: (x) => refusals.push(x),
    api: async (p, o) => { bodies.push(JSON.parse(o.body)); throw new Error('the document changed since you opened it; reload and read it again'); },
  });
  await send('v1');
  await send(undefined);
  assert.deepEqual(bodies, [{ decision: 'reject', comment: 'my comment', version: 'v1' }, { decision: 'reject', comment: 'my comment' }]);
  assert.equal(refusals.length, 2);
  assert.equal(drafts['r1/architect'], 'my comment');
});
