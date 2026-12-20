// Working time, waiting time, cache hit rate and medians. Pure functions, no dependencies, no node: imports.
// Times are ISO strings or Dates; `now` is always passed in.

export const ms = (t) => (t instanceof Date ? t.getTime() : Date.parse(t));
const valid = (n) => Number.isFinite(n);

/** The text above every cost figure: these are estimates from list prices. */
export const labelOf = (asOf) => (asOf ? `Estimate from API list prices as of ${asOf}` : 'Estimate from API list prices');

/**
 * Time at least one agent was working: the union of `[started, ended ?? last_seen]`, so parallel agents count once.
 * A run with no agent intervals uses its stage windows `{start, end}` instead, an open one ending at `now`.
 */
export function unionMs(agents, windows, now) {
  const ok = ([s, e]) => valid(s) && valid(e) && e >= s;
  let spans = (agents || []).map((a) => [ms(a.started), ms(a.ended ?? a.last_seen)]).filter(ok);
  if (!spans.length) spans = (windows || []).map((w) => [ms(w.start), ms(w.end ?? now)]).filter(ok);
  let total = 0;
  let edge = -Infinity;
  for (const [s, e] of spans.sort((a, b) => a[0] - b[0])) {
    if (e <= edge) continue;
    total += e - Math.max(s, edge);
    edge = e;
  }
  return total;
}

/** One entry per approval gate: how long it waited for a human (an undecided gate runs to `now`). */
export const waitsOf = (approvals, now) => (approvals || []).map((a) => ({
  gate: a.name,
  requested: a.requested,
  decided: a.decided ?? null,
  ms: Math.max(0, ms(a.decided ?? now) - ms(a.requested)) || 0,
}));

export const waitingMs = (approvals, now) => waitsOf(approvals, now).reduce((sum, w) => sum + w.ms, 0);

/** cache_read over every input token kind; null when there are none. */
export function cacheHitRate(tokens) {
  if (!tokens) return null;
  const total = (tokens.input || 0) + (tokens.cache_read || 0) + (tokens.cache_write_5m || 0) + (tokens.cache_write_1h || 0);
  return total > 0 ? (tokens.cache_read || 0) / total : null;
}

/** Median of `key` over ledger rows with full coverage and a value; `over` rows count, `excluded` do not. */
export function median(rows, key) {
  const list = rows || [];
  const values = list.filter((r) => r.coverage === 'full' && typeof r[key] === 'number').map((r) => r[key]).sort((a, b) => a - b);
  const mid = values.length >> 1;
  const value = !values.length ? null : values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  return { value, over: values.length, excluded: list.length - values.length };
}

/** `{usd, messages, over, excluded}`, with `over` and `excluded` counted on `usd`. */
export function medianOf(rows) {
  const usd = median(rows, 'usd');
  return { usd: usd.value, messages: median(rows, 'messages').value, over: usd.over, excluded: usd.excluded };
}
