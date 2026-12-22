// Helpers for the document and page tests. Not a test file.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../lib/dashboard.mjs';
import { projectId } from '../lib/projects.mjs';
import { addRun, patchRun, runPath, setup } from './cost-fixtures.mjs';

export const TOKEN = 'secret-token-value';

/** Writes `files` (`{ '<path from base>': content }`) under `base`, making folders. */
export function put(base, files) {
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(base, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
}

export function run(root, id, files = {}) {
  addRun(root, { id, status: 'awaiting_human' });
  for (const sub of ['arch', 'spec', 'gates', 'logs']) fs.mkdirSync(runPath(root, id, sub), { recursive: true });
  put(runPath(root, id), files);
}

export function repo(t, yaml = '') {
  const { root } = setup(t, yaml);
  return { root, id: projectId(root) };
}

/** Gives the run a worktree where `claim` makes one, and returns it. */
export function worktree(root, id) {
  const dir = path.join(root, '.factory', 'worktrees', id);
  fs.mkdirSync(dir, { recursive: true });
  patchRun(root, id, { worktree: dir });
  return dir;
}

export async function boot(t, root, opts, token = TOKEN) {
  const { server } = createServer(root, token, opts);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}

/** A request with the path sent exactly as written (fetch would collapse `..`). */
export function raw(port, p, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: p, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, text, body: json });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

export const api = (port, p, opts = {}) => raw(port, p, { ...opts, headers: { 'x-factory-token': TOKEN, ...opts.headers } });
export const runDetail = async (port, id, project) => (await api(port, project ? `/api/p/${project}/runs/${id}` : `/api/runs/${id}`)).body;
/** `/page/<project>/<run>/<key>/` of a run, taken from a page URL in its detail. */
export const pageBase = (url) => url.split('?')[0].split('/').slice(0, 5).join('/') + '/';
