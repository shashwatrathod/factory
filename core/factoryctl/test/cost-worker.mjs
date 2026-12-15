// Child process for the concurrency test: waits for a shared start time, refreshes, prints the result.
import { refreshCost } from '../lib/cost.mjs';

const [root, id, claudeDir, startAt] = process.argv.slice(2);
const wait = Number(startAt) - Date.now();
if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
process.stdout.write(JSON.stringify(refreshCost(root, id, { claudeDir, waitMs: 2000 })));
