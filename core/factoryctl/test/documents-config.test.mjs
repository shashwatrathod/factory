import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../lib/config.mjs';
import { setup } from './cost-fixtures.mjs';

const load = (t, yaml) => () => loadConfig(setup(t, yaml).root);

test('B-01 folder settings are validated', (t) => {
  for (const key of ['locations', 'assets']) {
    for (const value of ['docs', 'null', '{ a: 1 }', '[1]', '[docs, [a]]']) {
      assert.throws(load(t, `documents: { ${key}: ${value} }\n`), (e) => e.exitCode === 2 && e.message.includes(`documents.${key} must be a list of folders`), `${key}: ${value}`);
    }
    for (const entry of ['/etc', '..', 'docs/../x', '.', './', '', './.', '.git', 'docs/.GIT/x', '.factory', 'a/.Factory']) {
      const want = `documents.${key}: "${entry}" is not allowed; name a folder inside the repository other than its root, .git or .factory`;
      assert.throws(load(t, `documents: { ${key}: [${JSON.stringify(entry)}] }\n`), (e) => e.message.includes('invalid factory config:') && e.message.includes(want), `${key}: ${entry}`);
    }
  }
  for (const value of ['docs', '[docs]', 'null']) {
    assert.throws(load(t, `documents: ${value}\n`), /documents must be a mapping/, value);
  }
  assert.deepEqual(load(t, 'documents: { locations: [docs/arch, .github/x], assets: [site] }\n')().documents, { format: 'markdown', locations: ['docs/arch', '.github/x'], assets: ['site'] });
});

test('B-18 format is validated', (t) => {
  for (const value of ['md', 'HTML', 'null', '[html]', '""']) {
    assert.throws(load(t, `documents: { format: ${value} }\n`), (e) => e.exitCode === 2 && e.message.includes('documents.format must be one of markdown, markdown+html, html'), value);
  }
  for (const value of ['markdown', 'markdown+html', 'html']) assert.equal(load(t, `documents: { format: ${value} }\n`)().documents.format, value);
});

test('B-02 the default format', (t) => {
  assert.equal(load(t, '')().documents.format, 'markdown');
});

test('B-02 document defaults', (t) => {
  const { documents } = load(t, '')();
  assert.deepEqual(documents.locations, []);
  assert.deepEqual(documents.assets, []);
});
