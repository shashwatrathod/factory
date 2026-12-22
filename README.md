# Software Factory

A software factory for **Claude Code** (primary) and **Google Antigravity**. It runs a task or GitHub
issue through triage, an architecture debate when one is warranted, a behaviour spec, test-first
implementation in a Docker sandbox, independent verification and a draft pull request. Humans approve
designs and merge. The factory never merges.

It uses only the harnesses themselves (skills, subagents, hooks) plus a small Node CLI that owns run
state. No SDK, no orchestrator service. The pattern follows
[addyosmani/factory](https://github.com/addyosmani/factory).

**Visual guide:** open [docs/guide.html](docs/guide.html) in a browser.

## Requirements

Node 20+, git with at least one commit in the repo, Docker (or set `execution.mode: host`), and `gh`
for issues and pull requests.

## Install

Claude Code:

```
/plugin marketplace add ~/Programming/factory
/plugin install factory@software-factory
```

Or for one session: `claude --plugin-dir ~/Programming/factory/dist/claude`.

Antigravity:

```
agy plugin install ~/Programming/factory/dist/antigravity
```

## Quick start

In the repository you want to automate:

1. `/factory:init` and answer the questions.
2. `/factory:run "add DELETE /todos/:id"` or `/factory:run #142`.
3. Approve gates in the chat or in `/factory:dashboard`.
4. Review and merge the draft PR on GitHub.

The factory keeps its files in `.factory/`. A new setup is **private**: Git ignores them, and they have no history or
backup. Choose **team** at `init` (or run `factoryctl init-mode team` later) to commit the charter, config, decisions and
sandbox. See [private and team](docs/CONFIG.md#where-the-files-are-private-and-team).

## Dashboard

`/factory:dashboard` prints a localhost URL with a token; open it in a browser. The sidebar has **Runs** (cards by
pipeline stage), **Inbox** (approvals, questions, stopped runs and pull requests that need you) and **Agents** (a time
lane per working agent). Click a run to open its panel, where you read the documents and approve or request changes.
Details: [docs/CONFIG.md](docs/CONFIG.md#the-dashboard-page).

## Commands

In Antigravity each command is `/factory-<name>`.

| Command | What it does |
| --- | --- |
| `/factory:init` | Writes the charter, config and sandbox into `.factory/`, private or for the team |
| `/factory:run` | Runs a task, issue or `--next` queue item. `--arch`, `--no-arch`, `--unattended` |
| `/factory:resume <id>` | Continues a parked or interrupted run |
| `/factory:status` | What needs you, the review queue, blocked runs |
| `/factory:dashboard` | Live dashboard (Runs, Inbox, Agents) with gate approval |
| `/factory:triage --sweep` | Labels untriaged issues |
| `/factory:revise --pr <n>` | Addresses requested changes |
| `/factory:monitor` | Health sweep of the default branch |
| `/factory:tune` | Proposes charter and config changes from run history |

## Safety

Gates and run order are enforced by `factoryctl`, not by prompts. A hook blocks merges, force pushes
and edits to the charter, and asks you to confirm every gate approval. Hooks are a guardrail, not a
security boundary: **turn on branch protection for your default branch.** See [docs/LIMITS.md](docs/LIMITS.md).

## Develop

`npm install && npm test && npm run build && npm run test:e2e && npm run validate`

Edit `src/` and `core/`, never `dist/`. `dist/` is committed so the plugin installs without a build.

[Architecture](docs/ARCHITECTURE.md) · [Configuration](docs/CONFIG.md) · [Harness notes](docs/HARNESS-NOTES.md)
