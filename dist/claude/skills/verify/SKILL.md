---
name: verify
description: Software factory verification stage (also used for the critique stage). An independent agent reads the diff cold and records a verdict.
---
Run factoryctl as: `node "${CLAUDE_PLUGIN_ROOT}/bin/factoryctl.mjs"`.

Spawn the agent named by `run next` (`factory:factory-verifier` for verify,
`factory:factory-critic` for critique) with the Agent tool (`subagent_type` as named, `model` from `run next` when given). Give it only: the run directory, the worktree
path, the slice's behaviour IDs and the factoryctl command. Do **not** describe the implementation or
your opinion of it.

Tell the agent that the `--findings` text must begin with 3 to 5 `- ` lines (the verdict and the reasons that
matter, one short sentence each); the board shows the first one.

Read the recorded verdict (`factoryctl run show`):
- `ACCEPT` → end the stage `ok`.
- `REJECT` → end the stage `fail`. The factory sends the run back to implement; pass the findings along.
- No verdict recorded → spawn once more. Never record a verdict yourself.
