import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOverview, renderOverview, loadBoards } from '../dashboard/projects.js';

const NOW = Date.parse('2026-12-15T12:00:00.000Z');
const HOSTILE = '<img src=x onerror=alert(1)> "><script>alert(1)</script> &';
const APP = 'app-one-1a2b3c';
const GONE = 'gone-aaaaaa';
const FAIL = 'fail-0a0b0c';
const PR = 'https://github.com/o/r/pull/7';

const entry = (id, name, over = {}) => ({ id, name, available: true, running: 0, needs_you: 0, cost_today_usd: 0, unreadable: 0, error: null, ...over });
const card = (over = {}) => ({
  id: 'r1', title: 'Fix it', issue: null, status: 'running', state: 'active', started: '2026-12-15T11:30:00.000Z', needs: null,
  live: { text: null, running: 0, total: 0, stale: 0, mode: 'agents' }, ...over,
});
const board = (cards) => ({ repo: 'x', error: null, server_now: '2026-12-15T12:00:00.000Z', columns: [], cards, unreadable: [], hidden_done: 0 });

const projects = () => [
  entry(APP, 'App One', { running: 2, needs_you: 3, cost_today_usd: 0.25 }),
  entry(GONE, 'Gone', { available: false, cost_today_usd: null }),
  entry(FAIL, 'Flaky', { cost_today_usd: null, error: 'ledger unreadable' }),
];
const boards = () => ({
  [APP]: board([
    card({ id: 'g1', title: 'Redesign', issue: 12, status: 'awaiting_human', state: 'waiting', needs: { kind: 'gate', gate: 'architect', artifact: 'arch/ARCHITECTURE.md' } }),
    card({ id: 'p1', title: 'Fix rounding', status: 'pr_open', state: 'pr', needs: { kind: 'pr', url: PR, command: null } }),
    card({ id: 'b1', title: 'Doctor check', status: 'blocked', state: 'blocked', needs: { kind: 'blocked', reason: 'gate_misconfigured: test' } }),
    card({ id: 'a1', title: 'Cost poller', live: { text: '3 proposers, 1 running', running: 1, total: 3, stale: 0, mode: 'agents' } }),
    card({ id: 'a2', title: 'Board page', live: { text: 'implementer running', running: 1, total: 1, stale: 0, mode: 'agents' } }),
    card({ id: 'd1', title: 'Old run', status: 'done', state: 'done' }),
  ]),
  [FAIL]: { error: 'boom' },
});
const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

test('board B-49 All projects view', () => {
  const model = buildOverview(projects(), boards(), NOW);

  // Needs you: registry order, then card order; each row has the project, the card and the need.
  assert.deepEqual(model.needs.map((n) => [n.project, n.id, n.text]), [
    [APP, 'g1', 'approve architect'],
    [APP, 'p1', 'review PR'],
    [APP, 'b1', 'gate_misconfigured: test'],
  ]);
  assert.equal(model.needs[0].name, 'App One');
  assert.equal(model.needs[1].url, PR);
  // Running: each project's running cards with their live text.
  assert.deepEqual(model.running.map((r) => [r.project, r.id, r.live]), [[APP, 'a1', '3 proposers, 1 running'], [APP, 'a2', 'implementer running']]);
  assert.deepEqual(model.projects.map((p) => [p.id, p.state]), [[APP, 'ok'], [GONE, 'unavailable'], [FAIL, 'error']]);
  assert.equal(model.projects[2].error, 'boom');
  assert.equal(model.total, 0.25);
  assert.equal(model.empty, false);

  const html = renderOverview(model);
  assert.match(html, /Needs you/);
  assert.match(html, /Running/);
  assert.ok(html.indexOf('approve architect') < html.indexOf('review PR') && html.indexOf('review PR') < html.indexOf('gate_misconfigured: test'));
  assert.match(html, new RegExp(`<a href="#p=${APP}">App One</a>`));
  assert.match(html, /#12 Redesign/);
  assert.match(html, /3 proposers, 1 running/);
  assert.match(html, /\$0\.25 today across 3 projects/);
  assert.match(html, /unavailable \(folder not found\)/);
  assert.match(html, /boom/);
  assert.match(html, /Cost poller/);
  assert.ok(!html.includes(`href="#p=${GONE}"`), 'an unavailable project is not a link');
  assert.deepEqual(hrefs(html).filter((h) => !h.startsWith('#p=')), [PR], 'only the PR url is not a project link');
  // The project rows carry their counts; the failed fetch keeps the rest intact.
  assert.match(html, /2 running/);
  assert.match(html, /3 need you|3 needs you/);
  // Decisions are made in the project view.
  for (const word of ['<button', '<textarea', 'Approve', 'Request changes']) assert.ok(!html.includes(word), word);

  // An empty registry, and a registry where nothing needs attention.
  const empty = renderOverview(buildOverview([], {}, NOW));
  assert.match(empty, /No projects registered\. Run <code>factoryctl projects add<\/code> in a repository\./);
  assert.ok(!empty.includes('Nothing needs you.'));
  const calm = renderOverview(buildOverview([entry(APP, 'App One')], { [APP]: board([card()]) }, NOW));
  assert.match(calm, /Nothing needs you\./);
  assert.match(calm, /\$0\.00 today across 1 project\b/);
  assert.ok(!/<li[^>]*class="need/.test(calm));
});

test('board B-49 All projects view escapes everything and links only to #p=<id> or https', () => {
  const ps = [entry(APP, HOSTILE, { cost_today_usd: null }), entry('../x', HOSTILE), entry(FAIL, HOSTILE)];
  const bs = {
    [APP]: board([
      card({ id: 'x"><b>', title: HOSTILE, issue: HOSTILE, needs: { kind: 'blocked', reason: HOSTILE }, status: 'blocked', state: 'blocked', live: { text: HOSTILE } }),
      card({ id: 'p', title: 'pr', needs: { kind: 'pr', url: 'javascript:alert(1)', command: null } }),
      card({ id: 'q', title: 'running', live: { text: HOSTILE } }),
    ]),
    '../x': board([card({ id: 'z', title: 'traversal', needs: { kind: 'blocked', reason: 'no' } })]),
    [FAIL]: { error: HOSTILE },
  };
  const html = renderOverview(buildOverview(ps, bs, NOW));
  assert.ok(!html.includes('<img') && !html.includes('<script') && !html.includes('"><script') && !html.includes('x"><b>'), html);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'text is shown literally');
  for (const h of hrefs(html)) assert.match(h, new RegExp(`^(#p=${APP}|#p=${FAIL}|https://.+)$`), h);
  assert.ok(!html.includes('javascript:') || !hrefs(html).some((h) => h.includes('javascript:')), 'no javascript: href');
  assert.ok(!hrefs(html).includes('#p=../x'), 'an id that fails the syntax is not linked');
});

test('board B-49 boards are loaded per available project and a failed fetch is that project only', async () => {
  const urls = [];
  const api = async (url) => {
    urls.push(url);
    if (url.includes(FAIL)) throw new Error('boom');
    return board([card()]);
  };
  const out = await loadBoards(api, projects(), (id) => `/api/p/${id}`);
  assert.deepEqual(urls.sort(), [`/api/p/${APP}/board`, `/api/p/${FAIL}/board`].sort());
  assert.equal(out[APP].cards.length, 1);
  assert.deepEqual(out[FAIL], { error: 'boom' });
  assert.equal(GONE in out, false);
});
