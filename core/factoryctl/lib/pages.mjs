// What the dashboard may show of a project's documents, and the sealed route that serves HTML pages.
// A displayed page is untrusted code: it gets a key that opens only this route, and only the folders listed here.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadConfig } from './config.mjs';
import { loadRun, readGate, runDir } from './run.mjs';

const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', svg: 'image/svg+xml; charset=utf-8', png: 'image/png', gif: 'image/gif', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
};
/** Sent with every answer under `/page/`. Never add `allow-same-origin` or `allow-top-navigation`: either breaks the seal. */
const HEADERS = {
  'content-security-policy': "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads allow-modals; frame-ancestors 'self'",
  'access-control-allow-origin': '*',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
};
const LIMIT = 200;
const WALK_LIMIT = 5000; // files and folders looked at while listing documents

/** One-way from the token, so a page that reads its own address learns nothing about the token. */
export const pageKey = (token, project, run) => crypto.createHmac('sha256', token).update(`page\0${project}\0${run}`).digest('base64url');

const realOf = (p) => {
  try { return fs.realpathSync.native(p); } catch { return null; }
};
const within = (dir, p) => p.startsWith(dir + path.sep);
const hidden = (parts) => parts.some((p) => p.startsWith('.'));
const extOf = (name) => path.extname(name).slice(1).toLowerCase();
const partsOf = (folder) => folder.split('/').filter((p) => p && p !== '.');
const statOf = (p) => {
  try { return fs.statSync(p); } catch { return null; }
};

/** The configured folders, read on every call. A config that does not load lists none. */
function settings(root) {
  try {
    const { format, locations, assets } = loadConfig(root).documents;
    return { format, locations: locations.map(partsOf), assets: assets.map(partsOf) };
  } catch {
    return { format: 'markdown', locations: [], assets: [] };
  }
}

/** Where the run's copy of the repository is, relative to the root: its own worktree once it has one. */
function baseOf(root, run) {
  const parts = ['.factory', 'worktrees', run.id];
  const own = realOf(path.join(root, ...parts));
  return own && run.worktree && realOf(run.worktree) === own ? parts : [];
}

/**
 * The folders that may be read, as `{ parts, real }`. A folder that is a link to somewhere it could not be configured
 * (outside its base, the base itself, `.git` or `.factory`) is left out.
 */
function folders(root, base, configured) {
  const top = realOf(path.join(root, ...base));
  if (!top) return [];
  return configured.flatMap((folder) => {
    const real = realOf(path.join(top, ...folder));
    if (!real || !within(top, real) || path.relative(top, real).split(path.sep).some((p) => ['.git', '.factory'].includes(p.toLowerCase()))) return [];
    return [{ parts: [...base, ...folder], real, repo: true }];
  });
}

/** The run's own `arch/` and `spec/`, only while they are real folders of the run. */
function runFolders(root, id) {
  const own = realOf(runDir(root, id));
  if (!own) return [];
  return ['arch', 'spec'].flatMap((sub) => {
    const real = realOf(path.join(own, sub));
    return real === path.join(own, sub) ? [{ parts: ['.factory', 'runs', id, sub], real }] : [];
  });
}

/** Everything a run's pages may load. The checkout's folders stay readable beside the worktree's: run pages link to them. */
function allowed(root, run) {
  const { locations, assets } = settings(root);
  const listed = [...locations, ...assets];
  const base = baseOf(root, run);
  return [...runFolders(root, run.id), ...folders(root, [], listed), ...(base.length ? folders(root, base, listed) : [])];
}

/**
 * The real file behind the root-relative `parts`, or null. Both the address and the link target must be in one of
 * `dirs` with nothing hidden below it, and have a type in `types`.
 */
function resolveIn(root, dirs, parts, types = TYPES) {
  if (parts.some((p) => !p || p === '.' || p === '..' || /[/\\\0]/.test(p))) return null;
  const named = dirs.some((d) => parts.length > d.parts.length && d.parts.every((p, i) => p === parts[i]) && !hidden(parts.slice(d.parts.length)));
  if (!named || !Object.hasOwn(types, extOf(parts.at(-1)))) return null;
  const real = realOf(path.join(root, ...parts));
  if (!real || !Object.hasOwn(types, extOf(real)) || !statOf(real)?.isFile()) return null;
  const inside = dirs.filter((d) => within(d.real, real) && !hidden(path.relative(d.real, real).split(path.sep)));
  // A repository folder must not lead into the factory's own files or Git's, even through a link.
  const kept = ['.factory', '.git'].map((name) => realOf(path.join(root, name))).filter(Boolean);
  return inside.some((d) => !d.repo || d.parts[0] === '.factory' || !kept.some((k) => within(k, real))) ? real : null;
}

// ---- run detail ----------------------------------------------------------------------------------

/**
 * Files below `dir` as paths from it, hidden ones skipped. Linked folders are not entered. `budget.left` bounds the
 * entries looked at, and is below zero when some were not; a folder in `budget.seen` is not walked again.
 */
function walk(dir, under = [], budget = { left: WALK_LIMIT, seen: new Set() }) {
  let entries = [];
  try {
    const here = path.join(dir, ...under);
    const { dev, ino } = fs.statSync(here);
    if (budget.seen.has(`${dev}:${ino}`)) return [];
    budget.seen.add(`${dev}:${ino}`);
    entries = fs.readdirSync(here, { withFileTypes: true });
  } catch { return []; }
  return entries.filter((e) => !e.name.startsWith('.')).flatMap((e) => {
    if (--budget.left < 0) return [];
    return e.isDirectory() ? walk(dir, [...under, e.name], budget) : [[...under, e.name]];
  });
}

/** A page's address, or null without a prefix or when the file is gone again. */
const urlOf = (prefix, real, parts) => {
  const s = prefix && statOf(real);
  return s ? `${prefix}${parts.map(encodeURIComponent).join('/')}?v=${s.mtimeMs}-${s.size}` : null;
};
const listed = (entries) => Object.fromEntries(entries.filter(([, url]) => url));

/** The repository's documents under `locations`, a `.md` and `.html` pair counting as one. */
function repository(root, run, prefix) {
  const base = baseOf(root, run);
  const dirs = folders(root, base, settings(root).locations);
  const docs = new Map(); // path without extension -> { md, html }
  const budget = { left: WALK_LIMIT, seen: new Set() };
  for (const d of dirs) {
    for (const rest of walk(path.join(root, ...d.parts), [], budget)) {
      const parts = [...d.parts, ...rest];
      const kind = /\.(md|html)$/.exec(parts.at(-1))?.[1];
      const real = kind && resolveIn(root, dirs, parts, { md: true, html: true });
      if (!real) continue;
      const name = parts.slice(base.length).join('/');
      const stem = name.slice(0, -kind.length - 1);
      (docs.get(stem) ?? docs.set(stem, {}).get(stem))[kind] = { name, real, parts };
    }
  }
  // By full path; a pair stands where its first file does (`.html` sorts before `.md`).
  const first = (d) => (d.html ?? d.md).name;
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const shown = [...docs.values()].sort((a, b) => byName(first(a), first(b))).slice(0, LIMIT);
  const pages = shown.flatMap((d) => (d.html ? [d.html] : [])).sort((a, b) => byName(a.name, b.name));
  return {
    files: shown.flatMap((d) => (d.md ? [d.md.name] : [])).sort(),
    pages: listed(pages.map((p) => [p.name, urlOf(prefix, p.real, p.parts)])),
    truncated: docs.size > LIMIT || budget.left < 0,
  };
}

/** The text of one listed repository Markdown file, or null. */
export function repositoryDoc(root, run, name) {
  const base = baseOf(root, run);
  if (!/\.md$/.test(name)) return null;
  const file = resolveIn(root, folders(root, base, settings(root).locations), [...base, ...name.split('/')], { md: true });
  return file && fs.readFileSync(file, 'utf8');
}

/**
 * Identifies a gate's document and its HTML version as they are now, or null when neither exists. A decision that
 * carries an older value is refused.
 */
export function gateVersion(root, id, name) {
  const artifact = readGate(root, id, name)?.artifact;
  if (!artifact) return null;
  const dir = path.resolve(runDir(root, id));
  const hash = crypto.createHash('sha256');
  let found = false;
  for (const rel of new Set([artifact, artifact.replace(/\.md$/, '.html')])) {
    const file = path.resolve(dir, rel);
    let content = null;
    if (within(dir, file) && statOf(file)?.isFile()) {
      try { content = fs.readFileSync(file); } catch { content = Buffer.from('unreadable'); }
    }
    found ||= content !== null;
    hash.update(`${rel}\0${content === null ? -1 : content.length}\0`);
    if (content) hash.update(content);
  }
  return found ? hash.digest('base64url') : null;
}

/** The document fields of a run's detail. */
export function documentsView(root, id, page) {
  const run = loadRun(root, id);
  const prefix = page && `/page/${page.project}/${encodeURIComponent(run.id)}/${pageKey(page.token, page.project, run.id)}/`;
  // Versions before page addresses: a file edited in between then gets an old version, which is refused, not a new one.
  const versions = {};
  for (const file of walk(path.join(runDir(root, run.id), 'gates'))) {
    const gate = /^approval-([\w-]+)\.json$/.exec(file.join('/'))?.[1];
    if (!gate || readGate(root, run.id, gate)?.status !== 'pending') continue;
    const version = gateVersion(root, run.id, gate);
    if (version) versions[gate] = version;
  }
  const own = runFolders(root, run.id);
  const pages = [];
  const outdated = []; // Markdown files changed after their HTML version
  for (const sub of ['arch', 'spec']) {
    for (const rest of walk(path.join(runDir(root, run.id), sub))) {
      const parts = ['.factory', 'runs', run.id, sub, ...rest];
      const real = /\.html$/.test(rest.at(-1)) && resolveIn(root, own, parts);
      if (!real) continue;
      const name = [sub, ...rest].join('/');
      pages.push([name, urlOf(prefix, real, parts)]);
      const md = name.replace(/\.html$/, '.md');
      if (statOf(path.join(runDir(root, run.id), md))?.mtimeMs > statOf(real)?.mtimeMs) outdated.push(md);
    }
  }
  return { documents: { format: settings(root).format }, pages: listed(pages), outdated, versions, repository: repository(root, run, prefix) };
}

// ---- the page route ------------------------------------------------------------------------------

function answer(res, code, type, body) {
  res.writeHead(code, { 'content-type': type, ...HEADERS });
  res.end(body);
}

export const refusePage = (res, code, error) => answer(res, code, 'application/json; charset=utf-8', JSON.stringify({ error }));

const same = (a, b) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * The refused path for the log, without the key. Control and invisible characters go first, so they cannot split the
 * key past the removal, and removal repeats, so taking one copy out cannot join another. A segment that does not
 * decode still has its `%XX` bytes turned into characters for the same reason.
 */
function loggable(segments, key) {
  let out = segments.map((s) => {
    try { return decodeURIComponent(s); } catch { return s.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))); }
  }).join('/').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '');
  while (out.includes(key)) out = out.replaceAll(key, '');
  return out;
}

/**
 * `GET /page/<project>/<run>/<key>/<path from the repository root>`. The path is taken as sent, not normalised, so a
 * `..` in it is refused and never applied. Every refusal looks the same.
 */
export function servePage(req, res, { token, resolve, readFile = fs.readFileSync }) {
  const [, , ...segments] = req.url.split(/[?#]/)[0].split('/');
  const decoded = segments.map((s) => {
    try { return decodeURIComponent(s); } catch { return null; }
  });
  const [project, id, key, ...parts] = decoded;
  const missing = () => refusePage(res, 404, 'not found');
  if (!project || !id || !key || !/^[\w.-]+$/.test(id) || id.startsWith('.') || !same(key, pageKey(token, project, id))) return missing();
  let file = null;
  try {
    const root = resolve(project);
    if (req.method === 'GET' && root && parts.every((p) => p !== null)) file = resolveIn(root, allowed(root, loadRun(root, id)), parts);
  } catch { /* a run or project that cannot be read has no pages */ }
  if (!file) {
    console.error(`page refused: ${loggable(segments.slice(3), key)}`);
    return missing();
  }
  let body;
  try { body = readFile(file); } catch { return refusePage(res, 500, 'cannot read the file'); }
  return answer(res, 200, TYPES[extOf(parts.at(-1))], body);
}
