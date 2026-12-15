import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSummary, statusText, summaryFromTriage, summaryFromFindings } from '../dashboard/summary.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('board B-01 parseSummary grammar and nulls', () => {
  const ok = (text, want) => assert.deepEqual(parseSummary(text), want, JSON.stringify(text));
  ok('## Summary\n- one\n- two\n\n## Next\n- no', ['one', 'two']);
  ok('### SUMMARY  \n* a\n* b', ['a', 'b']);
  ok('arch_needed: true\n\n## Summary\n- x', ['x']);
  ok('<!-- factory-run: r1 -->\n## Summary\n- x', ['x']);
  ok('# Spec: title\n\n## summary\n- x', ['x']);
  ok('## Summary\n- first line\n  continues here\n    and here\n- second', ['first line continues here and here', 'second']);
  ok('## Summary\n\n- a\n\n- b\n\n\n- c', ['a', 'b', 'c']);
  ok('## Summary\n- 1\n- 2\n- 3\n- 4\n- 5\n- 6\n- 7', ['1', '2', '3', '4', '5']);
  ok('## Summary\r\n- crlf\r\n- two\r\n', ['crlf', 'two']);
  ok('## Summary\n- a\nplain text\n- not counted', ['a']);
  ok('## Summary\n- a\n### Later\n- not counted', ['a']);

  for (const text of [
    '', '   ', 'no heading at all\n- a', '## Context\n- a\n## Summary\n- b', '### Intro\n## Summary\n- b',
    '# Summary\n- a', '#### Summary\n- a', '## Summary\n', '## Summary\nplain text only', '## Summary\n\n## Next\n- a',
    '## Summarised\n- a', '##Summary\n- a', `${'x'.repeat(8192)}\n## Summary\n- late`,
  ]) ok(text, null);
  // The heading may start exactly inside the first 8,192 characters; the bullets may run past it.
  const pad = `${'x'.repeat(8100)}\n`;
  ok(`${pad}## Summary\n- inside`, ['inside']);
  ok(`${pad}## Summary\n${'- y\n'.repeat(3)}`, ['y', 'y', 'y']);
  for (const bad of [null, undefined, 42, {}, ['## Summary\n- a']]) assert.equal(parseSummary(bad), null);
});

test('board B-02 statusText, triage array, findings', () => {
  assert.equal(statusText(['**Bold** and *it* and _under_ and `code` and [link](http://x.y/z)']), 'Bold and it and under and code and link');
  assert.equal(statusText(['  spaced \t out\n  words  ']), 'spaced out words');
  assert.equal(statusText(['snake_case_name stays']), 'snake_case_name stays');
  assert.equal(statusText(['<b>x</b> <script>alert(1)</script>']), '<b>x</b> <script>alert(1)</script>');
  assert.equal(statusText(['first', 'second']), 'first');
  assert.equal(statusText([]), null);
  assert.equal(statusText(null), null);
  const long = statusText(['a'.repeat(300)]);
  assert.equal(long.length, 140);
  assert.ok(long.endsWith('…'));
  assert.equal(statusText(['b'.repeat(140)]), 'b'.repeat(140));
  assert.equal(statusText(['b'.repeat(141)]).length, 140);

  assert.deepEqual(summaryFromTriage({ summary: ['a', ' ', 7, 'b', '', null, 'c'] }), ['a', 'b', 'c']);
  assert.deepEqual(summaryFromTriage({ summary: ['1', '2', '3', '4', '5', '6'] }), ['1', '2', '3', '4', '5']);
  for (const bad of [{}, { summary: [] }, { summary: ['', ' '] }, { summary: 'text' }, { summary: { 0: 'a' } }, null, undefined, 'x']) assert.equal(summaryFromTriage(bad), null);

  assert.deepEqual(summaryFromFindings('- ok\n- fine\n- good\nthen prose\n- not leading'), ['ok', 'fine', 'good']);
  assert.deepEqual(summaryFromFindings('\n- a\n- b\n- c\n- d\n- e\n- f'), ['a', 'b', 'c', 'd', 'e']);
  for (const bad of ['', 'prose first\n- a', '-no space\n- a', '* star', null, undefined, 3]) assert.equal(summaryFromFindings(bad), null);
});

const AGENTS = ['triager', 'architect', 'proposer', 'specifier', 'implementer', 'verifier', 'critic'];
const SKILLS = ['triage', 'architect', 'verify', 'spec', 'pr'];
const TEMPLATES = ['architect/references/approach-template.md', 'spec/references/spec-template.md', 'pr/references/pr-template.md'];
const DISTS = [['dist/claude', (s) => s], ['dist/antigravity', (s) => `factory-${s}`]];

test('board B-03 prompts, templates and skills require a Summary', () => {
  const agentFiles = AGENTS.flatMap((a) => [`src/agents/factory-${a}.md`, ...DISTS.map(([d]) => `${d}/agents/factory-${a}.md`)]);
  for (const file of agentFiles) {
    const text = read(file);
    assert.match(text, /## Summary/, file);
    assert.match(text, /3 to 5 bullets/, file);
  }
  for (const file of ['triager'].flatMap((a) => [`src/agents/factory-${a}.md`, ...DISTS.map(([d]) => `${d}/agents/factory-${a}.md`)])) {
    assert.match(read(file), /`summary` array of 3 to 5 strings/, file);
  }
  for (const a of ['verifier', 'critic']) {
    for (const file of [`src/agents/factory-${a}.md`, ...DISTS.map(([d]) => `${d}/agents/factory-${a}.md`)]) {
      assert.match(read(file), /`--findings` text must begin with 3 to 5 `- ` lines/, file);
    }
  }

  for (const tpl of TEMPLATES) {
    const src = read(`src/skills/${tpl}`);
    const first = src.split('\n').find((l) => /^##\s/.test(l));
    assert.equal(first, '## Summary', tpl);
    for (const [d, name] of DISTS) {
      const [skill, ...rest] = tpl.split('/');
      assert.equal(read(path.join(d, 'skills', name(skill), ...rest)), src, `${d} ${tpl}`);
    }
  }

  const need = {
    triage: /`summary` array of 3 to 5 strings/,
    architect: /## Summary/,
    verify: /`--findings` text must begin with 3 to 5 `- ` lines/,
    spec: /## Summary/,
    pr: /## Summary/,
  };
  for (const skill of SKILLS) {
    for (const file of [`src/skills/${skill}/SKILL.md`, ...DISTS.map(([d, name]) => `${d}/skills/${name(skill)}/SKILL.md`)]) {
      assert.match(read(file), need[skill], file);
    }
  }
});
