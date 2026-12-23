// The release version, in the sources and in the built plugin manifests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from 'yaml';

const read = (rel) => fs.readFileSync(new URL(`../../../${rel}`, import.meta.url), 'utf8');

test('package, plugin source and built manifests read 0.2.0', () => {
  assert.equal(JSON.parse(read('package.json')).version, '0.2.0');
  assert.equal(parse(read('src/plugin.yaml')).version, '0.2.0');
  assert.equal(JSON.parse(read('dist/claude/.claude-plugin/plugin.json')).version, '0.2.0');
  assert.equal(JSON.parse(read('dist/antigravity/plugin.json')).version, '0.2.0');
});
