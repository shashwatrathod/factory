// Where the factory keeps its files, and which of them are private. Everything that needs a policy path asks here.
import fs from 'node:fs';
import path from 'node:path';
import { FactoryError, assetDir, git, writeFile } from './util.mjs';
import { factoryHome } from './projects.mjs';

export const CONFIG = '.factory/factory.yaml';
export const IGNORE = '.factory/.gitignore';
export const CHARTER = '.factory/CHARTER.md';
export const LEGACY_CHARTER = 'docs/factory/CHARTER.md';
/** Only a human writes these. Both charters are listed, so neither layout can be edited or swapped by an agent. */
export const HUMAN_OWNED = [CHARTER, LEGACY_CHARTER, CONFIG, IGNORE];

const has = (root, rel) => fs.existsSync(path.join(root, rel));

/** A setup made before everything moved into `.factory/`. */
export const isLegacy = (root) => !has(root, CHARTER) && has(root, LEGACY_CHARTER);
export const charterRel = (root) => (isLegacy(root) ? LEGACY_CHARTER : CHARTER);
export const decisionsRel = (root) => (isLegacy(root) ? 'docs/factory/decisions' : '.factory/decisions');
export const isSetUp = (root) => [CONFIG, CHARTER, LEGACY_CHARTER].some((f) => has(root, f));

/** Git decides the mode, so no setting can disagree with what would be committed. */
export const modeOf = (root) => (git(root, ['check-ignore', '-q', CONFIG], { allowFail: true }) !== null ? 'private' : 'team');

/** The ignore rule that hides the config, as `<source>:<line> "<pattern>"`, or null. */
export function hidingRule(root) {
  if (modeOf(root) !== 'private') return null;
  const [, source, line, pattern] = git(root, ['check-ignore', '-v', CONFIG]).split('\t')[0].match(/^(.*?):(\d+):(.*)$/);
  return `${source}:${line} "${pattern}"`;
}

const real = (p) => {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
};

/**
 * Whether the hook's guards apply: a `.factory/` folder is enough, even without a config. The user-level registry
 * folder has the same name, so it counts only when it also holds policy.
 */
export function guarded(root) {
  const dir = path.join(root, '.factory');
  try {
    if (!fs.statSync(dir).isDirectory()) return false;
  } catch {
    return false;
  }
  return real(dir) !== real(factoryHome()) || isSetUp(root);
}

/** The absolute paths of the policy an agent reads. */
export const policyFiles = (root) => ({ charter: path.join(root, charterRel(root)), config: path.join(root, CONFIG) });

export const configPaths = (root) => ({
  mode: modeOf(root),
  ...policyFiles(root),
  decisions: path.join(root, decisionsRel(root)),
  protected: [charterRel(root), CONFIG, IGNORE, '.factory/current'],
});

export const UNATTENDED_NEEDS_TEAM = 'unattended runs need team mode: CI and cron cannot see private files';

/** A run started without its policy would silently use the defaults. */
export function requirePolicy(root, { unattended = false } = {}) {
  for (const [what, file] of [['config', path.join(root, CONFIG)], ['charter', path.join(root, charterRel(root))]]) {
    if (!fs.existsSync(file)) throw new FactoryError(`no factory ${what} at ${file}; run init first`, 2);
  }
  if (unattended && modeOf(root) === 'private') throw new FactoryError(UNATTENDED_NEEDS_TEAM, 2);
}

/**
 * Run data carries its own ignore file, so it stays out of commits even on a checkout that has no
 * `.factory/.gitignore`. Called wherever one of these folders is used.
 */
export function ignoreRuntime(root, ...names) {
  for (const name of names) {
    const file = path.join(root, '.factory', name, '.gitignore');
    if (!fs.existsSync(file)) writeFile(file, '*\n');
  }
}

/** The factory block for `AGENTS.md`, or with `absolute` paths for a private session's context. */
export function agentsSection(root, tier, { absolute = false } = {}) {
  const at = (rel) => (absolute ? path.join(root, rel) : rel);
  const vars = { tier, charter: at(charterRel(root)), decisions: at(decisionsRel(root)) };
  return fs.readFileSync(path.join(assetDir('templates'), 'agents-section.md'), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k]);
}
