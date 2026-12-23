---
name: factory-run
description: Run one task or GitHub issue through the software factory pipeline, from triage to a draft pull request. Only for repositories set up with factory init.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

You orchestrate. `factoryctl` owns the state and decides the next stage; agents do the stage work.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"` (written `factoryctl` below). Write that command out in full each time;
do not put the path in a shell variable.

Arguments: `$ARGUMENTS`

## Start

1. `factoryctl config paths` prints where the policy files are (`charter`, `config`, `decisions`) and the
   mode. If the file named by `config` is missing, tell the user to run `/factory-init` and stop.
2. Read the file named by `charter`.
3. Create the run:
   - `#123` → `factoryctl run new --issue 123`
   - free text → `factoryctl run new --task "<text>"`
   - `--next` → pick the oldest open issue labelled `factory:ready-to-implement` with
     `gh issue list --label factory:ready-to-implement --state open --json number,createdAt`; stop if none.
   Pass `--unattended`, `--arch` or `--no-arch` through when given.
4. A `STOP:` reply means stop and tell the user the reason. Do not work around it.

## Loop

Repeat:

1. `factoryctl check-stop`. If it prints `STOP:`, run `factoryctl run block "<reason>"` and go to Finish.
2. `factoryctl run next` and act on `action`:

**`stage`** — `factoryctl run stage start <stage>`, then invoke the factory skill `factory-<skill>`, where
`<skill>` is the `skill` field (a name that is not a factory skill is a repository skill). Delegate to `agent` using `model`.
Then `factoryctl run stage end <stage> --status ok|fail [--note "<why>"]`. A refused `ok` states what
is missing: do that work, never force it. Pass `feedback` to the agent when present.

**`await_gate`** — the human decides.
- Attended: summarise the artifact in chat (the decisions and open questions, not the whole file) and
  give its path. Then start `factoryctl gate wait <gate> --timeout 86400` in the background so a
  dashboard decision wakes you.
  Use `run_command` as an asynchronous command. If you are not notified when it finishes, tell the user
  to say "continue" after deciding in the dashboard.
  Discuss with the user for as long as they like. Apply their changes by re-delegating to the stage
  agent. Only when they clearly approve: `factoryctl gate decide <gate> approve --comment "<summary>"`
  (the harness asks them to confirm). If they want it redone: `... reject --comment "<what to change>"`.
  Never approve on your own judgment, and never treat silence or a question as approval.
- Unattended: post the artifact as a comment on the issue (`gh issue comment`) if there is one, run
  `factoryctl run park`, and go to Finish.

**`halt`** — report `reason`, go to Finish.

**`done`** — go to Finish.

**Policy changed** — a gate, verdict or stage command that answers `policy changed since this run started` has
done nothing. Show the user the difference between the named files and the copy in `<run_dir>/policy/`. Only when
they approve it: `factoryctl run policy accept` (the harness asks them to confirm). Verify and critique then run
again. Never restore or edit the files yourself. Unattended: run `factoryctl run park` and go to Finish.

## Delegating

Spawn agents with `invoke_subagent` with that custom agent. A new agent knows nothing about this conversation, so its prompt must
contain: the task, the run directory, the worktree path, the slice, any human feedback, the `charter` and
`config` paths that `run next` gave (both are in the main checkout, not in the worktree), its `documents` object when
it gave one, and the exact factoryctl command written out in full (`node "<SKILL_DIR>/../../bin/factoryctl.mjs"`).

Start every agent prompt with the line `FACTORY_RUN=<run id>` (the id `run new` printed). The factory's
hooks use it to record each agent's work, time and cost on the right run when several runs are active.

Do not do a stage agent's work yourself, and never tell the verifier or critic what the implementer did.

## Finish

Report the run id, status, the last `FACTORY_GATES:` line verbatim, the PR link, what still needs the
human, and anything you skipped or truncated. In unattended mode also write `summary.md` in the run
directory.

Shell commands can stop to ask the user for permission. Read files with your file tools, and run one
plain command per call: no shell variables, loops, heredocs or `cd … &&`.
