/** Model prices in USD per million tokens. This is the only file that holds prices. */
export const AS_OF = '2026-12-22';
export const KINDS = ['input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h'];
export const LONG_PROMPT_OVER = 100000;
export const FAST_DOUBLED = ['claude-opus-5-6', 'claude-opus-5-5','claude-fable-5-2'];

const P = (input, output, cache_read, cache_read_assumed = false) => ({ input, output, cache_read, cache_read_assumed });
const OPUS_5 = P(5, 25, 0.5);
const FABLE_OLD = P(10, 50, 0.25);

export const DEFAULT_PRICES = {
  'claude-opus-5-6': P(4, 20, 0.2),
  'claude-sonnet-5-6': P(2, 10, 0.1),
  'claude-opus-5-5': P(4, 20, 0.2),
  'claude-sonnet-5-5': P(2, 10, 0.1),
  'claude-haiku-5-5': P(0.1, 0.5, 0.01, true),
  'claude-fable-5-2': P(8, 40, 0.2),
  'claude-mythos-5-2': P(8, 40, 0.2),
  'claude-fable-5-1': FABLE_OLD,
  'claude-fable-5': P(10, 50, 1),
  'claude-mythos-5-1': FABLE_OLD,
  'claude-opus-5': OPUS_5,
  'claude-opus-4-8': OPUS_5,
  'claude-opus-4-7': OPUS_5,
  'claude-opus-4-6': OPUS_5,
  'claude-sonnet-5': P(2, 10, 0.2),
  'claude-sonnet-4-6': P(3, 15, 0.3),
};

const HAIKU_LONG = { input: 0.5, output: 2.5, cache_read: 0.05, cache_write_5m: 0.625, cache_write_1h: 1 };
const r9 = (x) => Math.round(x * 1e9) / 1e9;
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Fills the derived cache-write rates unless the entry already lists them. */
const withWrites = (r) => ({
  input: r.input,
  output: r.output,
  cache_read: r.cache_read,
  cache_write_5m: r.cache_write_5m ?? r9(1.25 * r.input),
  cache_write_1h: r.cache_write_1h ?? r9(2 * r.input),
});

const entryFor = (id, rates, assumed) => ({
  rates: withWrites(rates),
  cache_read_assumed: assumed,
  long_prompt: id === 'claude-haiku-5-5' ? { ...HAIKU_LONG } : null,
  fast_multiplier: FAST_DOUBLED.includes(id) ? 2 : 1,
});

/** The default table with `cfg.pricing` merged over it. Never throws; a bad entry makes that model unpriced. */
export function priceTable(cfg) {
  const problems = [];
  const models = {};
  for (const [id, d] of Object.entries(DEFAULT_PRICES)) models[id] = entryFor(id, d, d.cache_read_assumed);
  const table = { as_of: AS_OF, models };
  const pricing = cfg?.pricing;
  if (pricing === undefined) return { table, problems };
  if (!isMap(pricing)) return { table, problems: ['pricing: must be a map'] };
  if (pricing.models === undefined) return { table, problems };
  if (!isMap(pricing.models)) return { table, problems: ['pricing.models: must be a map'] };
  for (const [id, over] of Object.entries(pricing.models)) {
    const at = `pricing.models.${id}`;
    const start = problems.length;
    if (!isMap(over)) {
      problems.push(`${at}: must be a map of kinds`);
    } else {
      for (const [k, v] of Object.entries(over)) {
        if (!KINDS.includes(k)) problems.push(`${at}: unknown key "${k}" (allowed: ${KINDS.join(', ')})`);
        else if (!num(v)) problems.push(`${at}.${k}: must be a non-negative number (got ${JSON.stringify(v)})`);
      }
      const known = Object.hasOwn(DEFAULT_PRICES, id);
      if (!known) for (const k of ['input', 'output', 'cache_read']) if (over[k] === undefined) problems.push(`${at}: missing ${k}`);
      if (problems.length === start) {
        const base = known ? DEFAULT_PRICES[id] : {};
        // The derived writes follow the merged input, so they are not taken from the default.
        models[id] = entryFor(id, { ...base, ...over }, over.cache_read === undefined && base.cache_read_assumed === true);
      }
    }
    if (problems.length > start) models[id] = null;
  }
  return { table, problems };
}

/** Exact id, then the id without one trailing -YYYYMMDD, else null. A model with a bad override is null too. */
export function lookup(table, model) {
  if (typeof model !== 'string') return null;
  const find = (id) => (Object.hasOwn(table.models, id) ? { id, entry: table.models[id] } : undefined);
  const hit = find(model) || find(model.replace(/-\d{8}$/, ''));
  return hit && hit.entry ? hit : null;
}

const sum = (rates, tokens) => KINDS.reduce((s, k) => s + (tokens[k] || 0) * rates[k], 0);

/** Unrounded USD for tokens that all share one model, speed and long flag. */
export function rawUsd(table, model, tokens, speed = 'standard', long = false) {
  const hit = lookup(table, model);
  if (!hit) return null;
  const { entry } = hit;
  const rates = long && entry.long_prompt ? entry.long_prompt : entry.rates;
  return (sum(rates, tokens) / 1e6) * (speed === 'fast' ? entry.fast_multiplier : 1);
}

export const isLong = (tokens) => (tokens.input || 0) + (tokens.cache_read || 0) + (tokens.cache_write_5m || 0) + (tokens.cache_write_1h || 0) > LONG_PROMPT_OVER;

/** USD of one message, rounded to 6 decimals; null for an unknown model. */
export function messageUsd(table, model, tokens, speed = 'standard') {
  const x = rawUsd(table, model, tokens, speed, isLong(tokens));
  return x === null ? null : r6(x);
}

/** Recomputes each row's usd from its model buckets with the given table. */
export function repriceRows(rows, table) {
  const unpriced = new Set();
  const out = rows.map((row) => {
    let total = null;
    const bad = new Set();
    for (const b of row.models || []) {
      const x = rawUsd(table, b.model, b.tokens, b.speed, b.long);
      if (x === null) bad.add(b.model);
      else total = (total ?? 0) + x;
    }
    bad.forEach((m) => unpriced.add(m));
    return { ...row, usd: total === null ? null : r6(total), unpriced: [...bad].sort(), as_of: table.as_of, repriced: true };
  });
  const priced = out.filter((r) => r.usd !== null);
  return { usd: priced.length ? r6(priced.reduce((s, r) => s + r.usd, 0)) : null, unpriced: [...unpriced].sort(), rows: out };
}
