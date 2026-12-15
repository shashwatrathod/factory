import fs from 'node:fs';
import path from 'node:path';
import { readJson } from './util.mjs';
import { runsDir } from './run.mjs';
import { reportData } from './ledger.mjs';
import { folderExists } from './projects.mjs';

const NEEDS_YOU = ['awaiting_human', 'pr_open', 'blocked', 'failed'];
const r6 = (x) => Math.round(x * 1e6) / 1e6;

/**
 * One project's line for `/api/projects`: counts from its run.json files and today's cost from the ledger.
 * Reads only. One project's failure is that project's `error`, never a thrown error. Never returns a path.
 * `now` is a Date; "today" is its local calendar day.
 */
export function projectSummary(project, now) {
  const out = { id: project.id, name: project.name, available: false, running: 0, needs_you: 0, cost_today_usd: null, unreadable: 0, error: null };
  if (!folderExists(project.root)) return out;
  out.available = true;
  const hide = (e) => String(e.message).split(project.root).join('.'); // an error text must not carry the project's path
  try {
    const dir = runsDir(project.root);
    for (const id of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      let run = null;
      try { run = readJson(path.join(dir, id, 'run.json')); } catch { out.unreadable++; continue; }
      if (run?.status === 'running') out.running++;
      else if (NEEDS_YOU.includes(run?.status)) out.needs_you++;
    }
  } catch (e) {
    out.error = hide(e);
    return out;
  }
  try {
    const day = now.toDateString();
    const rows = reportData(project.root).runs.filter((r) => new Date(r.created).toDateString() === day);
    out.cost_today_usd = r6(rows.reduce((sum, r) => sum + (typeof r.usd === 'number' ? r.usd : 0), 0));
  } catch (e) {
    out.error = hide(e);
  }
  return out;
}
