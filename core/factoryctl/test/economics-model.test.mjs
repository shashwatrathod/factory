import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unionMs, waitingMs, waitsOf, cacheHitRate, median, medianOf, labelOf } from '../dashboard/economics-model.js';

const t = (hms) => `2026-12-01T${hms}.000Z`;
const MIN = 60000;

test('board B-13 union, waiting, cache rate, median', () => {
  const now = t('12:00:00');

  // Parallel and overlapping agents count once; touching intervals merge; an open agent ends at its last_seen.
  const agents = [
    { started: t('10:00:00'), ended: t('10:10:00'), last_seen: t('10:10:00') },
    { started: t('10:05:00'), ended: t('10:20:00'), last_seen: t('10:20:00') },
    { started: t('10:20:00'), ended: t('10:30:00'), last_seen: t('10:30:00') },
    { started: t('11:00:00'), ended: null, last_seen: t('11:05:00') },
    { started: null, ended: null, last_seen: t('11:30:00') },
  ];
  assert.equal(unionMs(agents, [], now), 30 * MIN + 5 * MIN);
  assert.equal(unionMs([agents[0]], [], now), 10 * MIN);
  assert.equal(unionMs([agents[0], agents[0]], [], now), 10 * MIN, 'the same interval twice');

  // With no agent intervals the stage windows are used, and an open window ends at now.
  const windows = [{ start: t('10:00:00'), end: t('10:30:00') }, { start: t('11:00:00'), end: null }, { start: t('10:20:00'), end: t('10:40:00') }];
  assert.equal(unionMs([], windows, now), 40 * MIN + 60 * MIN);
  assert.equal(unionMs([{ started: null, ended: null, last_seen: t('11:30:00') }], windows, now), 100 * MIN, 'an agent without a start is not an interval');
  assert.equal(unionMs(agents, windows, now), 35 * MIN, 'agent intervals win over windows');
  assert.equal(unionMs([], [], now), 0);
  assert.equal(unionMs(undefined, undefined, now), 0);
  assert.equal(unionMs([], [{ start: t('13:00:00'), end: null }], now), 0, 'a window that starts after now is not negative');

  // Waiting: approval gates only, an undecided gate runs to now.
  const approvals = [
    { name: 'spec', requested: t('10:00:00'), decided: t('10:30:00') },
    { name: 'architect', requested: t('11:00:00'), decided: null },
  ];
  assert.equal(waitingMs(approvals, now), 30 * MIN + 60 * MIN);
  assert.deepEqual(waitsOf(approvals, now), [
    { gate: 'spec', requested: t('10:00:00'), decided: t('10:30:00'), ms: 30 * MIN },
    { gate: 'architect', requested: t('11:00:00'), decided: null, ms: 60 * MIN },
  ]);
  assert.equal(waitingMs([], now), 0);
  assert.equal(waitingMs(undefined, now), 0);
  assert.equal(waitingMs(approvals, new Date(now)), 90 * MIN, 'now may be a Date');

  // Cache hit rate: cache_read over every input kind; null for a zero denominator.
  assert.equal(cacheHitRate({ input: 100, output: 999, cache_read: 300, cache_write_5m: 400, cache_write_1h: 200 }), 0.3);
  assert.equal(cacheHitRate({ input: 0, output: 5, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0 }), null);
  assert.equal(cacheHitRate({ input: 10, cache_read: 0 }), 0);
  assert.equal(cacheHitRate(null), null);
  assert.equal(cacheHitRate(undefined), null);

  // Median: only full-coverage rows with a value; odd takes the middle, even the mean of the two middle values.
  const rows = [
    { usd: 3, messages: 30, coverage: 'full' },
    { usd: 1, messages: 10, coverage: 'full' },
    { usd: 2, messages: 20, coverage: 'full' },
    { usd: 100, messages: 1000, coverage: 'partial' },
    { usd: null, messages: 5, coverage: 'full' },
    { usd: 7, messages: null, coverage: 'none' },
  ];
  assert.deepEqual(median(rows, 'usd'), { value: 2, over: 3, excluded: 3 });
  assert.deepEqual(median(rows, 'messages'), { value: 15, over: 4, excluded: 2 });
  assert.deepEqual(median(rows.slice(0, 2), 'usd'), { value: 2, over: 2, excluded: 0 });
  assert.deepEqual(median([{ usd: 4, coverage: 'full' }], 'usd'), { value: 4, over: 1, excluded: 0 });
  assert.deepEqual(median([{ usd: 4, coverage: 'partial' }, { usd: null, coverage: 'full' }], 'usd'), { value: null, over: 0, excluded: 2 });
  assert.deepEqual(median([], 'usd'), { value: null, over: 0, excluded: 0 });
  assert.deepEqual(median(undefined, 'usd'), { value: null, over: 0, excluded: 0 });
  assert.deepEqual(medianOf(rows), { usd: 2, messages: 15, over: 3, excluded: 3 });

  assert.equal(labelOf('2026-11-03'), 'Estimate from API list prices as of 2026-11-03');
});
