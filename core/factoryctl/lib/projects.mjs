import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { FactoryError, repoRoot, now } from './util.mjs';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{6}$/;
export const USAGE = 'usage: projects add [--path <dir>] | list [--json] | remove <id>';

/** Where the registry lives: `$FACTORY_HOME`, else `~/.factory`. */
export const factoryHome = () => process.env.FACTORY_HOME || path.join(os.homedir(), '.factory');
export const registryFile = () => path.join(factoryHome(), 'projects.json');

export const isProjectId = (id) => typeof id === 'string' && id.length <= 60 && ID.test(id);

const real = (p) => {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
};

/** `<slug of the folder name>-<first six hex of the sha256 of the realpath>`. */
export function projectId(root) {
  const dir = real(root);
  const slug = path.basename(dir).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'project';
  return `${slug}-${crypto.createHash('sha256').update(dir).digest('hex').slice(0, 6)}`;
}

/** Every entry as stored, after the file checks. A missing file is an empty registry. */
function load() {
  const file = registryFile();
  const bad = (reason) => Object.assign(new FactoryError(`cannot read ${file}: ${reason}`), { reason });
  let doc = { version: 1, projects: [] };
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw bad(e.message);
  }
  if (!doc || typeof doc !== 'object' || doc.version !== 1) throw bad(`unsupported version ${doc?.version}`);
  if (!Array.isArray(doc.projects)) throw bad('projects must be an array');
  return doc.projects;
}

const usable = (e) => e && typeof e === 'object' && isProjectId(e.id) && typeof e.root === 'string' && path.isAbsolute(e.root);

/** The entries a server may use: a well-formed id and an absolute root. */
export const readRegistry = () => load().filter(usable);

/** Writes the whole file through a temp file in the same directory and one rename. */
function save(projects) {
  const file = registryFile();
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, `${JSON.stringify({ version: 1, projects }, null, 2)}\n`);
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw Object.assign(new FactoryError(`cannot write ${file}: ${e.message}`), { reason: e.message });
  }
}

/** Registers the repository that contains `dir`. Adding the same real path again changes nothing. */
export function addProject(dir) {
  let isDir = false;
  try { isDir = fs.statSync(dir).isDirectory(); } catch { /* reported below */ }
  if (!isDir) throw new FactoryError(`not a directory: ${dir}`);
  const root = real(repoRoot(real(dir)));
  const id = projectId(root);
  const all = load();
  const known = all.find((p) => p?.id === id);
  if (known) return { project: known, added: false };
  const project = { id, name: path.basename(root), root, added: now() };
  save([...all, project]);
  return { project, added: true };
}

export function removeProject(id) {
  const all = load();
  const hit = all.find((p) => p?.id === id);
  if (!hit) throw new FactoryError(`no project "${id}"`);
  save(all.filter((p) => p !== hit));
  return hit;
}

export const folderExists = (root) => {
  try { return fs.statSync(root).isDirectory(); } catch { return false; }
};

/** The resolver the central server uses. Both functions read the file on every call. */
export function registryResolver() {
  return {
    resolve: (id) => (isProjectId(id) ? readRegistry().find((p) => p.id === id)?.root ?? null : null),
    list: () => readRegistry(),
  };
}

/** `projects add|list|remove`. Returns the text to print; a bad command throws. */
export function projectsCommand(sub, more, flags) {
  const usage = () => new FactoryError(USAGE);
  if (sub === 'add') {
    if (flags.path !== undefined && typeof flags.path !== 'string') throw usage();
    const { project, added } = addProject(flags.path ?? process.cwd());
    return `${added ? 'registered' : 'already registered'} ${project.id}  ${project.root}`;
  }
  if (sub === 'list') {
    const all = readRegistry().map((p) => ({ ...p, available: folderExists(p.root) }));
    if (flags.json) return all;
    return all.length ? all.map((p) => `${p.id}  ${p.name}  ${p.root}${p.available ? '' : '  (missing)'}`).join('\n') : 'no projects registered';
  }
  if (sub === 'remove' && more[0]) return `removed ${removeProject(more[0]).id}`;
  throw usage();
}
