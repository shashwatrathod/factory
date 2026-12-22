# Architecture

## Three layers

| Layer | Lives in | Responsibility |
| --- | --- | --- |
| Judgment | skills and agents (`src/`) | Triage, design, spec, code, review |
| State and enforcement | `factoryctl` (`core/`) | Stage order, gates, verdicts, stop conditions, sandbox |
| Policy | the target repo (`CHARTER.md`, `factory.yaml`) | What may be done, by whom, with what evidence |

The orchestrator skill asks `factoryctl run next` what to do. It cannot mark `implement` done unless
the last full gate run is GREEN, `verify` done without a recorded ACCEPT, or `verify` ACCEPT without
a passing revert-check.

## Ideas taken from addyosmani/factory

Default-deny charter, a gate verdict line nobody may paraphrase, a verifier that did not write the
code, a revert check, a hard review-queue limit, a deterministic claim branch, and no auto-merge.

## What differs

- A plugin installed once, with `init` per repo, instead of copied files.
- Claude Code and Antigravity built from one source.
- An architecture stage with parallel proposers, a debate round and a human gate.
- Behaviour specs with error flows and failure scenarios, traced to tests.
- Gates run in Docker without network access.
- The pipeline is data and can be changed per repo.
- A local dashboard that can approve gates.
- The revert check is a command, not an instruction to an agent.

## State

`.factory/runs/<id>/` (gitignored): `run.json`, `events.jsonl`, `arch/`, `spec/`, `gates/`, `logs/`,
`cost/` (`summary.json`, `records.jsonl`, `state.json`). `.factory/ledger.jsonl` (gitignored) holds one
line per settled run.
The policy sits beside it: `.factory/CHARTER.md`, `factory.yaml`, `decisions/` and `sandbox/`, private by default and
committed in team mode (`lib/layout.mjs`; older setups keep `docs/factory/`). In team mode approved decisions are
committed to the decisions folder, and the PR body carries the spec and evidence, so what matters survives the machine.
In private mode decisions stay on the machine and their text goes into the PR body. Each run also keeps the charter and
config it started with (`policy/`, `lib/policy.mjs`), and stops until a human accepts a change.

## Dashboard

`factoryctl dashboard` serves one repository: the board at `/`, the API at `/api/...`.
`factoryctl dashboard --all` serves every repository in `~/.factory/projects.json`: the same board, each project's API under
`/api/p/<id>/...`, `/api/projects` for the list and `/api/events` for the All projects stream. Both serve the same page files. The
page (`board.js`) loads `/api/projects`, draws the sidebar's project list (`nav.js`), and keeps one view mounted for the hash: a project
board on `/api/p/<id>` or the All projects view (`projects.js`). Switching stops the old view's stream, timers and drawer first.
Data stays in each project; the server only reads the registry and each project's own run files.

### Views, run panel and Economics

Runs, the start page (`board.js`, `board-model.js`), draws one card per run in pipeline-stage columns. A card opens the run panel (Agents,
Documents, Gates, Cost, Log, `drawer.js`), with the decision bar at its foot. The Inbox (`#v=inbox`) lists the cards that
need you with that panel beside the list, or over it on a narrow screen. Agents (`#v=agents`, `agents.js`) shows one
time lane per agent of up to 6 running runs, asking `runs/:id` for each after every board (while a run is running it
also asks every 30 s, and ages and bars move on each second); the panel's Agents tab draws
the same lanes, and an open agent is fetched again when its row changes. "Costs" in the sidebar (`shell.js`; glyphs in `icons.js`) opens the estimate view (`economics.js`). Every
request is built from an `apiBase` (`/api`, or `/api/p/<id>` in central mode). All cost figures are estimates from API list
prices and are labelled that way; an unknown cost is shown as unknown or "n/a", never as $0.0000.

Endpoints (each also exists as `/api/p/<id>/<route>`; all need the token and answer `no-store`):

| Route | Returns |
| --- | --- |
| `GET /api/board` | columns, cards (`needs`, `live`, `chips`, `status_line`, `cost`, `cost_refresh`), `unreadable[]`, `hidden_done`, `ledger`, `poller`. One corrupt `run.json` is listed in `unreadable` and does not fail the board |
| `GET /api/runs/:id` | the run as before, plus `board:{card, rounds, agents, economics}` |
| `GET /api/runs/:id/agents/:agentId` | what one agent was asked, did and reported (see below); an id that fails `^[A-Za-z0-9][\w.-]*$` or never appears in the run's events is 404 |
| `GET /api/economics` | `{label, as_of, runs, totals, cache_hit_rate, median}` from the ledger and live runs; writes nothing |
| `GET /api/projects`, `GET /api/projects/economics` | central mode: every registered project's summary, and every project's ledger rows with a `project` column |
| `POST /api/gates/:id/:gate` | a decision; `reject` without a comment is 400 `comment required` |
| `GET /api/events` | `data: changed` (central: `changed:<id>`), `event: cost` with `{"runs":[...]}` (central: plus `project`), `: ping` every 25 s |

The agent endpoint is the only code that reads a transcript for the HTTP process (`lib/transcript.mjs`). The path comes only
from the run's `cost/state.json` (`files`, version 1), never from the URL; its realpath must lie under
`<CLAUDE_CONFIG_DIR or ~/.claude>/projects`; nothing is scanned. Reads are bounded: the first 64 KB for what the agent was
asked and the last 256 KB for its tool use, files and final report (a cut first line is dropped), each text is cut to 16,000
characters (`truncated: true`), at most 200 tool uses are listed, and the body stays under 1 MB. When the transcript cannot be
used, `unavailable` carries one reason (`transcript outside projects directory`, `transcript not found`,
`cost state not readable`, `no cost data`), the report is null and "asked" falls back to the description of the Agent call.

The Summary contract: every agent prompt and artifact template opens with `## Summary` (3 to 5 bullets); `triage.json` has a
`summary` array and verdict findings start with `- ` lines. A card's status line is the first bullet of the latest artifact in
stage order, as plain text cut to 140 characters; an artifact without a Summary gives no status line and no fallback to an
earlier file (`dashboard/summary.js`).

The cost poller (`lib/cost-poller.mjs`) runs `factoryctl cost --run <id> --json` in a child process, one at a time across all
projects, for `running` runs only and only while a browser is connected (each project's `cwd` is its own root). A child that
runs longer than 30 s is killed and its run is skipped for 5 minutes; a failed or busy child is recorded in the card's
`cost_refresh` and retried. When a run's `cost/summary.json` changes, the stream sends `event: cost` and the page refetches at
most once per second. The server never parses a transcript for the board, run or economics endpoints.

## Cost

Cost is worked out after the fact from Claude Code transcripts, never at hook time. `lib/cost.mjs`
reads the main session and subagent files, attributes each message to a stage and agent from
`events.jsonl`, and prices it with `lib/pricing.mjs`. The refresh is incremental (it reads only bytes
added since the last call) and safe to run from several processes at once. `lib/ledger.mjs` appends a
line to `.factory/ledger.jsonl` when a run settles, from the CLI, with the USD frozen at that time.
The ledger is per machine. The dashboard API only reads the stored files. Antigravity runs have no
transcripts and report coverage `none`.
