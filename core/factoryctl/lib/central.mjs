import fs from 'node:fs';
import path from 'node:path';
import { readJson } from './util.mjs';
import { runsDir } from './run.mjs';
import { reportData } from './ledger.mjs';
import { folderExists } from './projects.mjs';
import { cacheHitRate, labelOf, medianOf } from '../dashboard/economics-model.js';

const NEEDS_YOU = ['awaiting_human', 'pr_open', 'blocked', 'failed'];
const r6 = (x) => Math.round(x * 1e6) / 1e6;
/** An error text must not carry the project's path. */
const hide = (root, e) => String(e.message).split(root).join('.');

/**
 * One project's line for `/api/projects`: counts from its run.json files and today's cost from the ledger.
 * Reads only. One project's failure is that project's `error`, never a thrown error. Never returns a path.
 * `now` is a Date; "today" is its local calendar day.
 */
export function projectSummary(project, now) {
  const out = { id: project.id, name: project.name, available: false, running: 0, needs_you: 0, cost_today_usd: null, unreadable: 0, error: null };
  if (!folderExists(project.root)) return out;
  out.available = true;
  try {
    const dir = runsDir(project.root);
    for (const id of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (id.startsWith('.')) continue; // the folder's own .gitignore
      let run = null;
      try { run = readJson(path.join(dir, id, 'run.json')); } catch { out.unreadable++; continue; }
      if (run?.status === 'running') out.running++;
      else if (NEEDS_YOU.includes(run?.status)) out.needs_you++;
    }
  } catch (e) {
    out.error = hide(project.root, e);
    return out;
  }
  try {
    const day = now.toDateString();
    const rows = reportData(project.root).runs.filter((r) => new Date(r.created).toDateString() === day);
    out.cost_today_usd = r6(rows.reduce((sum, r) => sum + (typeof r.usd === 'number' ? r.usd : 0), 0));
  } catch (e) {
    out.error = hide(project.root, e);
  }
  return out;
}

/**
 * `GET /api/projects/economics`: every available project's ledger rows with a `project` column, newest first.
 * One project's failure is that project's `error` and no rows. Reads stored files only; never returns a path.
 */
export function allEconomics(projects) {
  const rows = [];
  const infos = [];
  const totals = { runs: 0, messages: 0, usd: 0, tokens: {}, runs_without_cost: 0 };
  let asOf = null;
  for (const p of projects) {
    const info = { id: p.id, name: p.name, available: folderExists(p.root), error: null, as_of: null };
    infos.push(info);
    if (!info.available) continue;
    try {
      const d = reportData(p.root);
      info.as_of = d.as_of;
      if (!asOf || d.as_of > asOf) asOf = d.as_of;
      rows.push(...d.runs.map((r) => ({ ...r, project: p.id, project_name: p.name })));
      for (const k of ['runs', 'messages', 'usd', 'runs_without_cost']) totals[k] += d.totals[k];
      for (const [k, n] of Object.entries(d.totals.tokens)) totals.tokens[k] = (totals.tokens[k] || 0) + n;
    } catch (e) {
      info.error = hide(p.root, e);
    }
  }
  totals.usd = r6(totals.usd);
  rows.sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  return { label: labelOf(asOf), as_of: asOf, runs: rows, totals, cache_hit_rate: cacheHitRate(totals.tokens), median: medianOf(rows), projects: infos };
}
