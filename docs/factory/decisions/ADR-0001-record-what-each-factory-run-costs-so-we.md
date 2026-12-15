# ADR: Record run cost from Claude Code transcripts after the fact, with a per-machine ledger

## Status

Accepted: approved by a human on 2026-12-15.

## Context

We want to know whether the factory pays for itself. To do that, we must record the cost of each run: for every assistant message, its model, stage, agent, 5 token kinds and an estimated USD figure.

**Data sources.** The only source of usage data is Claude Code's private transcript JSONL: the session file plus `<session>/subagents/agent-<id>.jsonl`. In these files, `message.id` repeats across lines, so each id must count once. Claude Code deletes transcripts after `cleanupPeriodDays` (30 by default). The run events (`events.jsonl`) log session ids, agent ids and stage boundaries, but not transcript paths (`hook.mjs:130`).

**Charter rules:**
- Prices live only in `core/factoryctl/lib/pricing.mjs`.
- New interfaces, data models and config keys need a human first.
- `run.mjs` and `hook.mjs` are load-bearing.

**Code facts that constrain the design:**
- `loadConfig` runs in PreToolUse before the human-decision check (`hook.mjs:108`, then `:113`), and the bin allows the call when the hook throws (`factoryctl.mjs:75-82`).
- No code sets a run to `failed`; failed work ends as `blocked`.
- `syncRuns` marks runs `done` only from `pr_open`.
- The dashboard refetches about every 700 ms during a live run.
- The dashboard UI shows only `.md` and `logs/` artifacts.

## Decision

1. **Post-hoc parsing** in a new `core/factoryctl/lib/cost.mjs`. Transcripts are found by globbing `~/.claude/projects/*/<session>.jsonl` (or the same path under `$CLAUDE_CONFIG_DIR`), using the session ids in `events.jsonl`.
   - Subagent files are read only for agent ids that appear in this run's events.
   - Only complete lines are parsed.
   - Messages are deduplicated by `message.id` across files.
   - A subagent's stage is the stage that contains its `SubagentStart`. A main-session message's stage is the stage window that contains its timestamp. Anything else is `unattributed` and still counted.
   - `hook.mjs` and `run.mjs` are not changed.
2. **Prices** live in `pricing.mjs`: `DEFAULT_PRICES` in USD per million tokens, with an `AS_OF` date.
   - The optional override `pricing.models.<id>.<kind>` in `factory.yaml` is merged field by field.
   - Lookup is exact, then with the `-YYYYMMDD` suffix removed, then `null`.
   - An unknown model gives `usd: null`, and the model is listed under `unpriced`.
   - Pricing is never validated in `config.mjs` `validate()`. Problems are reported by `priceTable()` and printed by `cost`, `report` and `doctor`.
3. **Per-run storage** is `runs/<id>/cost/summary.json` plus `cost/records.jsonl`.
   - A stored summary is never replaced by one with fewer messages or fewer transcripts found (unless `--force`).
   - The CLI refreshes it for the current run after `check-stop`, `run next` and `run stage end`, so a snapshot exists before transcripts are deleted.
4. **Ledger** at `.factory/ledger.jsonl`. It is gitignored and append-only, and the latest line per run wins.
   - Each line holds USD, the prices' as-of date, and tokens by model and kind.
   - It is written by `bin/factoryctl.mjs` after `syncRuns`, from stored summaries only.
   - Lines are appended for `done` and `blocked` runs (blocked pending human confirmation), plus `failed` for forward compatibility.
   - A run with no transcripts gets a line with `coverage: "none"` and `usd: null`.
5. **Commands** `factoryctl cost` and `factoryctl report`.
6. **Dashboard API.** `overview()` and `detail()` gain `cost` keys that are read from stored files and never recomputed in a request. `cost/` is filtered out of `artifacts()`. The dashboard UI files are unchanged.

## Consequences

**Positive:**
- No load-bearing file changes.
- One parser, which can be tested against fixture transcripts.
- History can be repriced from the ledger's token counts.
- Cost failures never break a command or a hook.
- A bad price entry cannot disable the human-confirmation prompt.

**Negative:**
- The result depends on Claude Code's undocumented transcript format.
- A run that is never stepped by the CLI for 30 days loses its cost.
- Stage attribution for main-session messages is by time.
- The ledger is per machine.
- Session chat while a run is `pr_open` is charged to that run.
- Refreshing on `run next` reparses the main transcript, so the spec must measure that cost.

**Follow-ups:**
- The human must confirm the default price table, and whether blocked runs are ledgered.
- The fail-open of PreToolUse on any invalid config already exists and should be tracked as a separate bug.

## Alternatives rejected

- **Hook-time usage capture into a per-run usage log (approach 3):** it adds a second ingestion path and I/O in load-bearing `hook.mjs`, its cursor file races, and it silently misses the last turn when `Stop` never fires.
- **Appending the ledger from `run.mjs` `syncRuns` (approach 1):** a load-bearing edit with no benefit. It sits behind an unguarded `gh` parse, and its empty catch hides failures.
- **Longest-prefix price lookup:** it prices a new model at an older model's rate without saying so.
- **Strict `pricing` validation in `validate()`:** it would fail open on the human-decision prompt and sandbox enforcement.
- **Recomputing cost in dashboard handlers, or reconciling all of history on every `check-stop` (approach 2):** both stall hot paths, and the cost grows as history grows.
- **A committed or shared ledger:** it would cause merge conflicts on `main`. This is deferred unless the human needs team-wide numbers.
