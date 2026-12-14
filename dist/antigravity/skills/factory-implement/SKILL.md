---
name: factory-implement
description: Software factory implement stage. Claims the work, builds it test-first in a git worktree, and runs sandboxed gates until green.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`.

1. `factoryctl claim` (safe to repeat). If another run holds the claim, end the stage `fail`.
2. Spawn `factory-implementer` with `invoke_subagent` with that custom agent: run directory, worktree path, the slice and
   its behaviour IDs, expected files, any verifier findings or human feedback, and the factoryctl command.
3. `factoryctl check-stop`. A protected path listed here needs the user's explicit yes, recorded with
   `factoryctl run set approved_paths=<files>`. Unattended: block the run instead.
4. End the stage `ok`. It is refused unless the last full gate run is GREEN and the diff is within the
   limit. If the implementer gave up, end it `fail` with its reason.
