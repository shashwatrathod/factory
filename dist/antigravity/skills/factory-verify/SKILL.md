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

## Documents

`factoryctl run next` may give `documents` (`format`, `locations`, `outputs` for architect and spec, and `design` once
the architecture gate is approved). Pass it on to every agent you spawn. Without it, write and read Markdown.

- Write the files listed in `documents.outputs` (paths in the run directory) and read them back.
- Which file is the design: `documents.design` when given; it was approved, so read that one and no other. Otherwise,
  with `format` `html`,
  `arch/ARCHITECTURE.html` is the design, even if an `arch/ARCHITECTURE.md` exists (that one is left over and was not
  approved: delete it after carrying anything still current into the HTML). In the other formats the design is
  `arch/ARCHITECTURE.md`.
- Read the repository's architecture documents in the folders of `documents.locations` (relative to the repository root).
- A `.html` file says the same as the Markdown of the same name. In it use relative links only, never links that
  start with `/`, and no browser storage or cookies.
- With `format` `html`, `arch/ARCHITECTURE.html` stands alone and must open with an HTML comment holding `## Summary`
  and its 3 to 5 bullets, each at the start of a line. `spec/SPEC.md` and `arch/ADR.md` stay in Markdown.

