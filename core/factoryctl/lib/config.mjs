import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { FactoryError, assetDir } from './util.mjs';

export const TIERS = ['revival', 'greenfield', 'oss', 'client-production'];
const MODES = ['docker', 'host', 'auto'];
const TRAILERS = ['block', 'allow'];
const FORMATS = ['markdown', 'markdown+html', 'html'];
const WHEN = /^(always|arch_needed|load_bearing_touched|tier>=(revival|greenfield|oss|client-production)|issue_label:.+)$/;

export const loadDefaults = () =>
  YAML.parse(fs.readFileSync(path.join(assetDir('templates'), 'factory.default.yaml'), 'utf8'));

const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Objects merge key by key; arrays and scalars are replaced. */
function merge(base, over) {
  if (!isObject(base) || !isObject(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = merge(base[k], v);
  return out;
}

/**
 * A repo `pipeline:` list sets the order. Each entry is merged over the default stage
 * with the same id; unknown ids are custom stages. Default stages it omits keep their
 * relative position, so a repo only has to list what it changes.
 */
function mergePipeline(defaults, over) {
  if (!over) return defaults;
  if (!Array.isArray(over)) throw new FactoryError('pipeline must be a list');
  const byId = new Map(defaults.map((s) => [s.id, s]));
  const listed = over.map((s) => ({ ...(byId.get(s.id) || {}), ...s }));
  const listedIds = new Set(listed.map((s) => s.id));
  const out = [...listed];
  defaults.forEach((stage, i) => {
    if (listedIds.has(stage.id)) return;
    const prev = defaults.slice(0, i).reverse().find((p) => out.some((s) => s.id === p.id));
    let at = prev ? out.findIndex((s) => s.id === prev.id) + 1 : 0;
    // Stay behind any custom stages the repo placed right after the predecessor.
    while (prev && at < out.length && !defaults.some((d) => d.id === out[at].id)) at += 1;
    out.splice(at, 0, stage);
  });
  return out;
}

/** A folder the dashboard may read: inside the repository, and neither its root nor under `.git` or `.factory`. */
function badFolder(entry) {
  const parts = entry.split('/').filter((p) => p && p !== '.');
  return path.isAbsolute(entry) || entry.includes('..') || !parts.length || parts.some((p) => ['.git', '.factory'].includes(p.toLowerCase()));
}

function folderErrors(documents) {
  if (documents === undefined) return [];
  if (!isObject(documents)) return ['documents must be a mapping'];
  const format = documents.format === undefined || FORMATS.includes(documents.format) ? [] : [`documents.format must be one of ${FORMATS.join(', ')}`];
  return format.concat(['locations', 'assets'].flatMap((key) => {
    const list = documents[key];
    if (!Array.isArray(list) || !list.every((e) => typeof e === 'string')) return [`documents.${key} must be a list of folders`];
    return list.filter(badFolder).map((e) => `documents.${key}: "${e}" is not allowed; name a folder inside the repository other than its root, .git or .factory`);
  }));
}

export function validate(cfg) {
  const errors = folderErrors(cfg.documents);
  if (!TIERS.includes(cfg.tier)) errors.push(`tier must be one of ${TIERS.join(', ')}`);
  if (!MODES.includes(cfg.execution?.mode)) errors.push(`execution.mode must be one of ${MODES.join(', ')}`);
  if (!TRAILERS.includes(cfg.git?.ai_trailers)) errors.push(`git.ai_trailers must be one of ${TRAILERS.join(', ')}`);
  for (const k of ['review_queue_max', 'max_diff_lines', 'run_timeout_min']) {
    if (!Number.isInteger(cfg.limits?.[k]) || cfg.limits[k] < 0) errors.push(`limits.${k} must be a non-negative integer`);
  }
  for (const level of ['fast', 'full', 'deep', 'required']) {
    if (!Array.isArray(cfg.gates?.[level])) errors.push(`gates.${level} must be a list`);
  }
  const ids = new Set();
  for (const s of cfg.pipeline) {
    if (!s.id || !s.skill) errors.push(`every pipeline stage needs id and skill (${JSON.stringify(s)})`);
    if (ids.has(s.id)) errors.push(`duplicate stage id ${s.id}`);
    ids.add(s.id);
    if (s.when && !WHEN.test(s.when)) errors.push(`stage ${s.id}: unsupported when "${s.when}"`);
    const g = s.gate;
    if (g && g !== 'human' && g !== 'auto' && g !== 'human_pr') {
      if (!Array.isArray(g.human_if) || !g.human_if.every((c) => WHEN.test(c))) errors.push(`stage ${s.id}: unsupported gate`);
    }
  }
  const pr = cfg.pipeline.find((s) => s.id === 'pr');
  if (!pr) errors.push('the pr stage is required');
  else {
    if (pr.enabled === false) errors.push('the pr stage cannot be disabled');
    if (pr.gate !== 'human_pr') errors.push('the pr stage must keep gate: human_pr (the factory never merges)');
    if (pr.when && pr.when !== 'always') errors.push('the pr stage cannot be conditional');
  }
  if (errors.length) throw new FactoryError(`invalid factory config:\n  - ${errors.join('\n  - ')}`, 2);
  return cfg;
}

export function configPath(root) {
  return path.join(root, '.factory', 'factory.yaml');
}

export function loadConfig(root) {
  const defaults = loadDefaults();
  let repo = {};
  const file = configPath(root);
  if (fs.existsSync(file)) {
    try {
      repo = YAML.parse(fs.readFileSync(file, 'utf8')) || {};
    } catch (e) {
      throw new FactoryError(`cannot parse ${file}: ${e.message}`, 2);
    }
  }
  const { pipeline, ...rest } = repo;
  const cfg = merge(defaults, rest);
  cfg.pipeline = mergePipeline(defaults.pipeline, pipeline);
  return validate(cfg);
}
