# ADR: A kanban board page beside the frozen classic dashboard, with cost refreshed in a CLI child process

## Summary
- The new board is `board.html` at `/`. The classic `index.html`, `app.js`, `styles.css` and `markdown.js` stay byte-identical at `/index.html`, so B-65 is not edited.
- Pure logic goes in `.js` modules under `core/factoryctl/dashboard/`, shared by the browser, the server bundle and node tests.
- Cost refresh spawns `factoryctl cost --run <id> --json`: one child at a time, a 30 s kill, `running` runs only, and only while a browser is connected. A new `event: cost` is sent when `cost/summary.json` changes.
- Round, liveness, chips, working time and waiting time are derived from `events.jsonl` and the gate files. No load-bearing file changes.
- Every agent prompt and artifact template opens with `## Summary` (3 to 5 bullets). `triage.json` gains a `summary` array.

## Status

Accepted: approved by a human on 2026-12-15.

## Context

The task asks for a kanban board where a run is the card:
- columns from the pipeline, with role and model in each header;
- round and verdict chips, a live "who is working" line and a status line taken from the latest artifact's Summary;
- Needs-you controls;
- a live drawer with Agents, Documents, Gates, Cost and Log tabs, and an Economics view;
- cost pushed when it changes, with the browser refetching at most once per second.

Code facts that constrain the design:
- **B-65** (`core/factoryctl/test/cost-dashboard.test.mjs:140-153`) pins the sha256 of `app.js`, `index.html`, `styles.css` and `markdown.js` in core and in both `dist/` trees. Changing any of them means editing an existing test, which the charter forbids without a human.
- **Serving.** The server serves only `.html`, `.js` and `.css` (`dashboard.mjs:13`) from a hard-coded allowlist (`:160`). The types gate checks `dashboard/*.js` only.
- **Build.** esbuild bundles only `bin/factoryctl.mjs` and copies `dashboard/` verbatim (`scripts/build.mjs:120-134`). A separate worker module would not exist in `dist/`.
- **Cost.** `refreshCost` is synchronous, with an `Atomics.wait` lock (`cost.mjs:33,350`). It rewrites `summary.json` only when the content changed (`:338-340`). The `cost` CLI has no other side effects and exits non-zero on `busy` (`factoryctl.mjs:234-238`). From `dist/`, an incremental refresh and a forced refresh of this run (10 transcripts, 1.1 MB main transcript) each took 0.06 s wall time.
- **Data.** `listRuns` throws on one corrupt `run.json`, so `/api/runs` returns 500. Round is not stored (`run.mjs:343` resets iterations per slice).
- **Hook model.** The hook's `SubagentStop.model` is unreliable: for this run it reported `claude-opus-5-5` for the triager, but `cost/records.jsonl` prices all 8 of its messages as `claude-sonnet-5-5`.
- **Antigravity** sends no SubagentStart or SubagentStop events (`src/hooks/hooks.src.yaml:11-16`).

## Decision

1. **Pages.** `/` serves the new `board.html`. The classic view is unchanged at `/index.html`, and the board header links to it. Static allowlist additions: `board.html`, `board.css`, `board.js`, `drawer.js`, `economics.js`, `summary.js`, `board-model.js` and `economics-model.js`.
2. **API.**
   - New: `GET /api/board`, with per-run isolation (`unreadable[]`) and the newest 20 Done runs (`hidden_done`).
   - New: `GET /api/runs/:id/agents/:agentId`. This is the only route that reads transcripts. The path comes from `cost/state.json`, must realpath under `<claudeDir>/projects`, and reads are bounded to 64 KB from the head and 256 KB from the tail.
   - New: `GET /api/economics`, built on `reportData`.
   - Additive: a `board` key on `GET /api/runs/:id`.
   - Changed: `POST /api/gates/:id/:gate` returns 400 for a reject with a blank comment.
   - The shapes are in ARCHITECTURE.md section 6.
3. **SSE.**
   - `data: changed` is unchanged.
   - New `event: cost` with `{"runs":[ids]}`, sent when a run's `cost/summary.json` mtime moves.
   - A `: ping` comment every 25 s.
   - The browser refetches on either message, trailing, at most once per second.
4. **Cost poller.**
   - Every 5 s, while at least one SSE client is connected and no child is alive, spawn `process.execPath <dir of this module>/../bin/factoryctl.mjs cost --run <id> --json` with `cwd: root`, taking the next `running` run round-robin.
   - Kill the child after 30 s and skip that run for 5 min. A non-zero exit is recorded on the card as `cost_refresh`.
   - The executor can be injected through `createServer`'s new third argument.
5. **Derived state.**
   - Round = 1 + REJECT `verdict` events for the current `data.slice` at stages with `loop.on_reject`. It is not reset by `run.retried`.
   - Liveness: an agent counts as running for 10 min after its last event, extended to `run_timeout_min` while its latest tool event is a `PreToolUse`. After that it is stale. Runs with no subagent events show a stage-level line.
   - Header model: the configured rule copied from `nextAction`, with a parity test. The observed model comes from `records.jsonl` and is shown in the drawer.
   - Chips show PASS, REJECT, pending or skipped, and the API also carries the raw value.
6. **Summary contract.**
   - The heading matches `/^#{2,3}\s+summary\s*$/i` and must be the first `##`/`###` heading within 8 KB. It is followed by 1 to 5 `- `/`* ` bullets.
   - The latest artifact is chosen by stage order. If it has no Summary, the card shows no status line.
   - All 7 prompts, 3 reference templates and 5 SKILL.md files change. `triage.json` gains `summary: string[]`, and verdict findings lead with bullets.
7. **No changes** to `run.mjs`, `hook.mjs`, `quality.mjs`, `claim.mjs`, `cost.mjs`, `pricing.mjs` or `ledger.mjs`.
8. **Delivery.** Five slices (~200, 650, 200, 950 and 600 non-test lines). `/` switches only in slice 4.

## Consequences

**Positive:**
- B-65 and B-59 to B-69 stay green without edits. Rollback means pointing `/` back at `index.html`.
- Transcript parsing never runs in the HTTP process, so approve clicks stay responsive. The child path is a tested CLI and needs no build change.
- A corrupt run file degrades one card, not the board.
- No stored data model or load-bearing change. Old artifacts simply show no status line.

**Negative:**
- Two UIs exist until a later, human-approved change retires the classic one, which re-pins B-65.
- Each tick while a browser is open costs one node start, about 60 ms of CPU, for one running run.
- A killed child holds `refresh.lock` until the 30 s stale takeover. In that window, CLI snapshots return `busy` and `settleLedger` uses the stored summary, which the next settle heals.
- Full refetch on every change: fine for tens of runs, but not for hundreds of active ones.
- The copied model rule can drift from `nextAction`; a parity test guards it.
- The agent drawer exposes prompt and report text from `~/.claude` on a token-protected localhost page. That text disappears when Claude Code deletes old transcripts.
- Waiting time excludes PR review, because nothing records it.
- `/api/economics` still returns `{error}` when any `run.json` is corrupt, because `reportData` uses `listRuns`.

**Follow-ups:**
- A separate run to fix `agentModel` in `hook.mjs` (load-bearing). It matches the first `"model":"claude-…"` anywhere in the file.
- The spec stage measures two things: `cost --force` on a synthetic 50 MB transcript (raise the kill above 30 s if p99 exceeds 10 s), and event-loop delay under the poller (must stay below 50 ms).

## Alternatives rejected

- **Editing the classic files in place (approaches 2 and 3):** this breaks B-65, and that test can only be edited with explicit human approval. It gains nothing a new page does not.
- **In-process `refreshCost` on a timer (approach 1):** it is fast at today's sizes, but parse time grows with transcript size and cannot be bounded, and it would stall SSE, GETs and approve POSTs together.
- **A forked `lib/cost-worker.mjs` with quarantine and a crash cap (approach 2):** the file is not in `dist/`, so it fails with `MODULE_NOT_FOUND` in the installed plugin. A per-call CLI child gives the same isolation with no IPC.
- **A resident projection with `seq`/`epoch` card patches (approach 3):** it is a second implementation of run semantics that can drift from `run.mjs`, adds a client patch protocol, and contradicts "the browser refetches". Its own "when wrong" case (fewer than 20 runs, small logs) describes this repository.
- **Card fields on `/api/runs` (approach 1):** the classic page would pay for card work on every refetch, and the endpoint inherits the 500-on-one-bad-run behaviour.
- **`event: runs` id lists and a 16-client cap (approach 2):** they save little for a single local user.
- **Observed-first header model (approach 3, decision.md Q1):** the hook's model field is demonstrably wrong.
- **Choosing the latest artifact by mtime (approaches 1 and 3):** approach, critique and wireframe files are written after `decision.md` and would win on mtime. A re-run of an earlier stage would also reorder the files. Stage order is deterministic and easy to test.
