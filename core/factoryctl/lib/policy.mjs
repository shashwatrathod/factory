// A run keeps the charter and config it started with. Git cannot show an edit to a private file, so the factory
// compares the live files with that copy before it produces or relies on evidence.
import fs from 'node:fs';
import path from 'node:path';
import { FactoryError, writeFile } from './util.mjs';
import { CONFIG, charterRel } from './layout.mjs';

const COPIES = { charter: 'CHARTER.md', config: 'factory.yaml' };
export const liveFiles = (root) => ({ charter: charterRel(root), config: CONFIG });

const bytes = (file) => {
  try {
    return fs.readFileSync(file);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
};

/** Copies the live policy into `<dir>/policy/` and returns what to record on the run: which file each copy is of. */
export function copyPolicy(root, dir) {
  const record = {};
  for (const [kind, rel] of Object.entries(liveFiles(root))) {
    const live = bytes(path.join(root, rel));
    const copy = path.join(dir, 'policy', COPIES[kind]);
    if (live) writeFile(copy, live);
    else fs.rmSync(copy, { force: true });
    record[kind] = live ? rel : null;
  }
  return record;
}

/** The policy files that differ by any byte from the run's copy. A run without a record predates the check. */
export function policyChanges(root, dir, record) {
  if (!record) return [];
  return Object.entries(liveFiles(root)).flatMap(([kind, rel]) => {
    const live = bytes(path.join(root, rel));
    const recorded = record[kind];
    if (!recorded) return live ? [rel] : [];
    const copy = bytes(path.join(dir, 'policy', COPIES[kind]));
    return live && copy && live.equals(copy) ? [] : [live ? rel : recorded];
  });
}

export function requireUnchangedPolicy(root, dir, record) {
  const changed = policyChanges(root, dir, record);
  if (changed.length) {
    throw new FactoryError(`policy changed since this run started: ${changed.join(', ')}; review the change (the copy from the start is in ${dir}/policy/), then a human runs: factoryctl run policy accept`, 2);
  }
}
