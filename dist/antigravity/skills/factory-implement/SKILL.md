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

