# Configuration

`.factory/factory.yaml` is merged over [the defaults](../src/templates/factory.default.yaml).
Maps merge key by key; lists are replaced. `factoryctl config resolve` prints the result.

| Key | Meaning |
| --- | --- |
| `tier` | `revival`, `greenfield`, `oss`, `client-production` |
| `models.deep` / `models.fast` | Claude model for thinking and for building (Antigravity uses `pro`/`flash`) |
| `execution.mode` | `docker`, `auto` (Docker if present, else host), `host` |
| `execution.network_during_tests` | default `false` |
| `execution.enforce` | block bare host runs of gate commands |
| `gates.commands` | shell command per gate name. Put coverage thresholds inside the command |
| `gates.required` | a required gate with no command is `MISCONFIGURED` and stops the run |
| `gates.fast/full/deep` | which gates each level runs |
| `sandbox.deps_command` | installs dependencies, with network, into `sandbox.cache_paths` |
| `git.ai_trailers` | `block` (default) refuses a `git commit` or `gh pr create|edit` whose text has a `Co-Authored-By: Claude`, `Claude-Session:` or "Generated with Claude Code" line; `allow` lets them through |
| `limits.review_queue_max` | refuse new work when this many PRs wait |
| `limits.max_diff_lines` | non-test changed lines per slice (per run when it has one slice); each slice is counted from the commit where the previous one ended |
| `stop_conditions` | any of the five in the defaults; remove one to turn it off |
| `paths.protected` / `load_bearing` / `tests` | globs |
| `dashboard.port` / `resume_command` | `[]` disables headless resume |
| `dashboard.allow_resume` | whether a dashboard decision may start `resume_command`. Unset: `true` for `factoryctl dashboard`, `false` for `dashboard --all`. An explicit value is honoured in both |
| `pricing.models.<id>.<kind>` | USD per million tokens for the cost report; see [Prices](#prices) |
| `documents.format` | `markdown` (default), `markdown+html`, `html`: what agents write; see [HTML pages](#html-pages) |
| `documents.locations` | folders with this repository's architecture documents, shown in the dashboard; see [HTML pages](#html-pages) |
| `documents.assets` | more folders that HTML pages may load files from |

## Where the files are: private and team

Everything is in `.factory/`: `CHARTER.md`, `factory.yaml`, `decisions/`, `sandbox/` and run data. Git decides the mode: it
is `private` when `factory.yaml` is ignored and `team` otherwise. There is no config key. `factoryctl config paths` prints the
mode and the charter, config and decisions paths; `doctor` prints the mode and the charter.

| | `private` (default for a new setup) | `team` (`init-write` answer `mode: "team"`) |
| --- | --- | --- |
| `.factory/.gitignore` | `*` | everything except `.gitignore`, `CHARTER.md`, `factory.yaml`, `decisions/`, `sandbox/`, `ROUTINES.md`, `factory-headless.sh` |
| Guidance for agents | Claude: added at session start. Antigravity: the plugin's rules | a block in `AGENTS.md`, imported by `CLAUDE.md` |
| Claude deny rules | `.claude/settings.local.json`, added to `.git/info/exclude` if Git does not already ignore it | `.claude/settings.json` |
| Decision records | saved in the main checkout, not committed; the PR body carries the text | committed on the run's branch |
| Unattended runs | refused: CI and cron cannot see the files | supported |

**Private files have no history and no backup.** `git clean -fdx` deletes them, and checking out a teammate's team-mode
commit replaces your private charter and config. Teammates, CI and fresh clones see none of them.

`factoryctl init-mode team` turns a private setup into a team one. It lists the files to review and stages nothing. Going
back to private is manual.

Setups made earlier keep `docs/factory/CHARTER.md` and `docs/factory/decisions/`; nothing moves by itself. `run new` (and
`revise --pr` when it rebuilds a run) refuses to start without a charter and a config.

### A change during a run

Each run keeps a copy of the charter and config in `<run_dir>/policy/`. If a live file differs by any byte or is deleted,
`gates`, `revert-check`, `verdict` and `run stage start|end` for implement, revise, verify, critique and pr refuse, in both
modes. Restore the file, or have a human run `factoryctl run policy accept [--run <id>]`: it replaces the copy, clears the
gate result, revert-check and verdicts, and sets finished verify and critique stages back to pending. Each run is accepted
on its own. A verify or critique that was at work during the accept cannot record a verdict: start its stage (or revise)
again. A finished run (`pr_open`, `done` or `failed`) does not stop `gates`: they run, and nothing is recorded on it.
Starting one of those stages on it, as a revision does, is still checked. Runs started before this check have no copy and
are not checked. Edits to the sandbox Dockerfile are not caught.

## Several repositories

`factoryctl projects add [--path <dir>]`, `projects list [--json]` and `projects remove <id>` keep a list of
repositories in `~/.factory/projects.json` (set `FACTORY_HOME` to use another directory); `init-write` adds the
repository it runs in. `factoryctl dashboard --all [--port <n>]` serves every listed repository. The file
holds absolute local paths, and one token reaches the runs of every listed repository.

### The dashboard page

Open it with `/factory:dashboard` (Antigravity: `/factory-dashboard`), or run `factoryctl dashboard [--port <n>]` in the
repository and open the URL it prints. It listens on localhost only and the URL carries a token; after a restart, use the
new URL. The page is dark only.

The sidebar has three views for a project. The address names the view and the open run (`#v=agents&run=<id>`).

- **Runs** (the start page): one card per run, in pipeline-stage columns. A card shows its state and active time, the
  title, one line of detail (why it stopped, else the latest summary), then issue, slice and round (else the start date),
  the gate, verifier and critic checks once one has a result, and the cost. `+` after a cost means at least that much,
  `$–` an unknown cost, and `old` a cost whose refresh failed. Done cards leave out the detail line and the checks.
- **Inbox**: what needs you (approvals, questions, stopped runs, pull requests to review), with the run beside the
  list. A run waiting with nothing to approve says to answer the questions or resume in Claude Code.
- **Agents**: one time lane per agent for up to 6 running runs, quiet runs first. While a run is running it asks the
  server again every 30 seconds, and ages and bars move on each second.

Clicking a card or row opens the run panel, with the tabs Agents, Documents, Gates, Cost and Log. Approve and Request
changes are at its foot; Escape closes it when it lies over the page. Documents lists the run's markdown files and HTML
pages, and the documents in `documents.locations` (see [HTML pages](#html-pages)). Log shows
the run's events, its containers and the `.log` files in the run's `logs/` directory; other files there are not shown.

Approve and Request changes take the token only from the `x-factory-token` header, never from `?t=` in the address.
The page also sends which version of the gate's document it showed; if the document or its HTML version changed since,
the decision is refused and you are asked to reload. Decisions in chat are not checked this way.

There is no list view, command menu, keyboard shortcut set or new Costs page. "Costs" opens the estimate view described
below.

### HTML pages

A `.html` file beside a `.md` file (`ARCHITECTURE.html`, `ARCHITECTURE.md`) is its HTML version. The Documents tab shows
it in a frame, with a switch to Markdown and "Open in new tab".

`documents.format` says what agents write. With `markdown+html` they write both and you approve the Markdown; missing
HTML blocks nothing. With `html` the architecture document is `arch/ARCHITECTURE.html` alone, which the architect stage
requires and its gate names; it opens with an HTML comment holding the `## Summary` bullets. A left-over
`arch/ARCHITECTURE.md` keeps that gate from opening until it is deleted. A design already approved stays the design if
you change the format during a run. The spec and the decision
record keep their Markdown in every format. When a page is older than its Markdown, the Markdown is shown first.
An older plugin cannot finish a run that has only HTML: set `format: markdown` before rolling back.

```yaml
documents:
  format: markdown+html
  locations: [docs/architecture]   # documents to show; their folders may also be loaded from
  assets: [docs/assets]            # more folders pages may load from
```

Folders are relative to the repository root and searched without hidden files. They cannot be the root, `.git` or
`.factory`. At most 200 repository documents are listed. A run with a worktree shows the worktree's copies.

- **What a page can do.** It runs scripts and loads local and internet resources. It cannot reach the dashboard, its
  token or its API. Browser storage, cookies and links that start with `/` do not work; use relative links.
- **What a page can read.** The run's `arch/` and `spec/` folders, `locations` and `assets`, and only web file types
  (HTML, CSS, JavaScript, JSON, images, fonts, audio, video). **A page can send out anything it can read**, so never list
  a folder that holds secrets.
- **After approval.** A script loaded from the internet can change what a page shows, and a page can imitate a button.
  It cannot approve.
- A refused file is logged by the dashboard as `page refused: <path>`. Page addresses stop working when the dashboard
  restarts; reload it.
- Before relying on this, open `tests/e2e/hostile-page.html` in each browser you use; its comment says how.

### One project or several

`dashboard` and `dashboard --all` serve the same page files: `/` and `/board.html` are the board. The older
classic page was removed, so `index.html`, `app.js` and `styles.css` answer 404. Documents render as markdown in
both modes.

- The sidebar lists All projects and one entry per registered repository, with its running and needs-you counts. The
  chosen view and the open run are in the address: `#p=<id>` is one project, no hash or `#all` is All projects (also when only one
  repository is registered). A bookmark or a shared link keeps the view. An id that is not registered shows All projects
  with "Project not found".
- A repository whose folder is gone stays in the list as unavailable and cannot be selected until you remove it.
- At 760 px and below the sidebar opens from a Menu button; at 640 px and below its project entries become a select.
- All projects shows what needs you in every project, the running agents, and today's cost per project (the server's
  local day, an estimate). Approve and Request changes are in a project's own view, not here.
- A decision made in a project's view is written to that project. It starts `dashboard.resume_command` only when that
  repository's config has `dashboard.allow_resume: true`, which is the default under `factoryctl dashboard` and not under `dashboard --all`.
- The board shows the newest 20 finished runs. "Show" beside "N older runs hidden" loads the rest.
- The run panel's Log tab lists the running containers when you open "Containers".
- Click an agent in the run panel's Agents tab, or its row in the Agents view, to see what it was asked, what it did (the last 200 tool uses), the files it
  touched and its final report. The text is read from the agent's Claude Code transcript only on that click, only from a
  path listed in the run's `cost/state.json`, and only under `$CLAUDE_CONFIG_DIR/projects` (default `~/.claude/projects`).
  Claude Code deletes old transcripts; the panel then says why it is empty and shows the Agent-call description instead.
- "Costs" in the sidebar opens Economics, the cost estimate: the ledger table, the median of fully priced runs, the chosen run's cost by
  stage and model, time agents worked versus time spent waiting for approval (PR review time is not counted) and the cache
  hit rate. Under `dashboard --all` the All projects view loads every project's ledger with a Project column; an unavailable
  or failing project is listed and the others stay visible.

## Prices

`factoryctl cost` and `factoryctl report` price Claude Code transcripts with a built-in table
(`core/factoryctl/lib/pricing.mjs`, dated by `AS_OF`). To change or add a price, set
`pricing.models.<id>.<kind>`, in USD per million tokens. `<kind>` is `input`, `output`, `cache_read`,
`cache_write_5m` or `cache_write_1h`.

```yaml
pricing:
  models:
    claude-sonnet-5-5: { output: 12 }                        # only output changes
    claude-test-1: { input: 1, output: 5, cache_read: 0.1 }  # a model that is not built in
```

- An override merges field by field over the built-in entry. A model that is not built in needs `input`, `output` and `cache_read`.
- Cache writes are derived from `input` (5 minute writes cost 1.25 times, 1 hour writes 2 times) unless you list `cache_write_5m` or `cache_write_1h`.
- A message with `speed: fast` has all five rates doubled for `claude-opus-5-6`, `claude-opus-5-5` and `claude-fable-5-2` only.
- `claude-haiku-5-5` has fixed higher rates for a message whose prompt (input, cache read and cache writes) is over 100000 tokens. They cannot be overridden.
- `pricing` is not checked when the config loads. A bad entry makes that model unpriced (its tokens still count, its cost does not) and is listed under `problems:` by `cost` and `report`, and as a warning by `doctor`.
- A new price applies to stored records on the next refresh. Ledger lines keep the price they were settled with; `report --reprice` recomputes them for display.

## Changing the pipeline

List only the stages you change. Listed order wins.

```yaml
pipeline:
  - { id: critique, skill: verify, enabled: false }       # no second reviewer
```

```yaml
pipeline:
  - { id: spec, skill: spec, gate: human }                # always approve specs
  - { id: threat-model, skill: threat-model }             # your own skill, right after spec
```

```yaml
pipeline:
  - { id: architect, skill: architect, debate: { proposers: 2, rounds: 3 } }
  - { id: implement, skill: implement, loop: { max_iterations: 6 } }
```

A custom stage's `skill` is a repository skill in `.claude/skills/` or `.agents/skills/`.

- `when`: `always`, `arch_needed`, `load_bearing_touched`, `tier>=<tier>`, `issue_label:<name>`
- `gate`: `auto`, `human`, or `{ human_if: [<conditions>] }`

The `pr` stage cannot be removed, made conditional, or lose `gate: human_pr`.

## Services for tests

Rename `.factory/sandbox/compose.yaml.example` to `compose.yaml`. Keep the network `internal: true`.
