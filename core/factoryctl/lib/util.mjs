import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export class FactoryError extends Error {
  constructor(message, code = 1) {
    super(message);
    this.exitCode = code;
  }
}

export const now = () => new Date().toISOString();

export function git(cwd, args, opts = {}) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    if (opts.allowFail) return null;
    throw new FactoryError(`git ${args.join(' ')} failed: ${(e.stderr || e.message).toString().trim()}`);
  }
}

export function sh(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', ...opts });
}

/** The main repository root, even when called from inside a factory worktree. */
export function repoRoot(cwd = process.cwd()) {
  const common = git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir'], { allowFail: true });
  if (common && path.basename(common) === '.git') return path.dirname(common);
  return git(cwd, ['rev-parse', '--show-toplevel'], { allowFail: true }) || path.resolve(cwd);
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return fallback;
    throw new FactoryError(`cannot read ${file}: ${e.message}`);
  }
}

export function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

export const writeJson = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n');

export function slugify(text, max = 40) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '') || 'task';
}

/** Glob with `**`, `*` and `?`. A pattern without wildcards also matches everything below it. */
export function globToRegExp(glob) {
  let g = glob.replace(/^\.\//, '').replace(/\/$/, '');
  if (!/[*?]/.test(g)) return new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&')}(/.*)?$`);
  let out = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      if (g[i + 2] === '/') { out += '(?:.*/)?'; i += 2; } else { out += '.*'; i += 1; }
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

export const matchAny = (file, globs = []) => globs.some((g) => globToRegExp(g).test(file));

/** Parses `positional --flag value --bool -- rest`. */
export function parseArgs(argv) {
  const out = { _: [], flags: {}, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { out.rest = argv.slice(i + 1); break; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) out.flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) out.flags[a.slice(2)] = argv[++i];
      else out.flags[a.slice(2)] = true;
    } else out._.push(a);
  }
  return out;
}

/** Directory holding bundled assets: the plugin root when built, the source tree otherwise. */
export function assetDir(name) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, '..', name),
    path.join(here, '..', '..', '..', 'src', name),
  ];
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) throw new FactoryError(`asset directory "${name}" not found near ${here}`);
  return found;
}
