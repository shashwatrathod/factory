---
name: factory-verify
description: Software factory verification stage (also used for the critique stage). An independent agent reads the diff cold and records a verdict.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`.

Spawn the agent named by `run next` (`factory-verifier` for verify,
`factory-critic` for critique) with `invoke_subagent` with that custom agent. Give it only: the run directory, the worktree
path, the slice's behaviour IDs and the factoryctl command. Do **not** describe the implementation or
your opinion of it.

Tell the agent that the `--findings` text must begin with 3 to 5 `- ` lines (the verdict and the reasons that
matter, one short sentence each); the board shows the first one.

Read the recorded verdict (`factoryctl run show`):
- `ACCEPT` → end the stage `ok`.
- `REJECT` → end the stage `fail`. The factory sends the run back to implement; pass the findings along.
- No verdict recorded → spawn once more. Never record a verdict yourself.
