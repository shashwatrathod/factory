// Refreshes the stored cost summary of running runs (and of other runs that have none) while a browser is connected.
// The refresh is the bundled CLI in a child process (`cost --run <id> --json`), never a transcript parse in the server.
// One child is alive at a time across every project; a slow one is killed and its run is skipped for a while.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RUN_ID = /^[A-Za-z0-9][\w.-]*$/;
const BUSY = /cost refresh for run \S+ is busy/;
// `lib/` in source, `bin/` in both dist trees: the same relative path reaches the CLI entry file in each.
const BIN = fileURLToPath(new URL('../bin/factoryctl.mjs', import.meta.url));

/** The default `refresh(runId, root)`: argument array, no shell, `cwd` is that project's root. */
export const defaultRefresh = (runId, root) => spawn(process.execPath, [BIN, 'cost', '--run', runId, '--json'], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });

/**
 * `pending()` returns the `{ project, root, run }` triples of running runs in the projects being viewed (none without a
 * browser). Per (project, run) state is kept here: the last `cost_refresh` and the time until which the run is skipped.
 */
export function createPoller({ pending, refresh = defaultRefresh, tickMs = 5000, killMs = 30000, skipMs = 300000, now = () => new Date() }) {
  const runs = new Map();
  const states = new Map();
  let live = null;
  let lastKey = null;
  let lastTick = null;
  const keyOf = (c) => `${c.project}\0${c.run}`;

  function record(c, state, error, skip = false) {
    runs.set(keyOf(c), { cost_refresh: { state, at: now().toISOString(), error }, skipUntil: skip ? Date.now() + skipMs : 0 });
    states.set(c.project, state === 'ok' ? 'ok' : 'error');
  }

  function start(c) {
    let proc;
    try {
      proc = refresh(c.run, c.root);
    } catch (e) {
      return record(c, 'failed', String(e.message).slice(0, 200));
    }
    let stderr = '';
    let killed = false;
    proc.stdout?.resume();
    proc.stderr?.on('data', (d) => { if (stderr.length < 4096) stderr += d; });
    const timer = setTimeout(() => {
      killed = true;
      record(c, 'timeout', `killed after ${killMs} ms`, true);
      proc.kill('SIGKILL');
    }, killMs);
    const finish = (code, error) => {
      if (live?.proc !== proc) return;
      clearTimeout(timer);
      live = null;
      if (killed) return;
      const first = (error ? error.message : stderr.split('\n').find((l) => l.trim()) || `exited with code ${code}`).slice(0, 200);
      if (code === 0 && !error) record(c, 'ok', null, !!c.once); // a run only listed because it has no summary rests after one look
      else record(c, BUSY.test(first) ? 'busy' : 'failed', first);
    };
    proc.once('error', (e) => finish(null, e));
    proc.once('close', (code) => finish(code));
    live = { proc, timer, project: c.project, run: c.run };
  }

  /** Starts the next run's refresh, round-robin, unless a child is alive or every run is skipped. */
  function tick() {
    if (live) return;
    let all = [];
    try { all = pending().filter((c) => RUN_ID.test(c.run)); } catch { /* an unreadable registry: nothing this tick */ }
    if (!all.length) return;
    lastTick = now().toISOString();
    const from = all.findIndex((c) => keyOf(c) === lastKey) + 1;
    for (let i = 0; i < all.length; i++) {
      const c = all[(from + i) % all.length];
      if ((runs.get(keyOf(c))?.skipUntil ?? 0) > Date.now()) continue;
      lastKey = keyOf(c);
      return start(c);
    }
  }

  const timer = setInterval(tick, tickMs);
  timer.unref();
  return {
    tick,
    refreshOf: (project, run) => runs.get(`${project}\0${run}`)?.cost_refresh ?? null,
    view: (project) => ({ state: states.get(project) ?? 'idle', last_tick: lastTick, current: live?.project === project ? live.run : null }),
    /** Kills a live child and clears the timers. */
    stop() {
      clearInterval(timer);
      if (!live) return;
      clearTimeout(live.timer);
      live.proc.kill('SIGKILL');
      live = null;
    },
  };
}
