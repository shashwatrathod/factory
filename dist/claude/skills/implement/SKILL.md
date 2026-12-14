---
name: implement
description: Software factory implement stage. Claims the work, builds it test-first in a git worktree, and runs sandboxed gates until green.
---
Run factoryctl as: `node "${CLAUDE_PLUGIN_ROOT}/bin/factoryctl.mjs"`.

1. `factoryctl claim` (safe to repeat). If another run holds the claim, end the stage `fail`.
2. Spawn `factory:factory-implementer` with the Agent tool (`subagent_type` as named, `model` from `run next` when given): run directory, worktree path, the slice and
   its behaviour IDs, expected files, any verifier findings or human feedback, and the factoryctl command.
3. `factoryctl check-stop`. A protected path listed here needs the user's explicit yes, recorded with
   `factoryctl run set approved_paths=<files>`. Unattended: block the run instead.
4. End the stage `ok`. It is refused unless the last full gate run is GREEN and the diff is within the
   limit. If the implementer gave up, end it `fail` with its reason.
