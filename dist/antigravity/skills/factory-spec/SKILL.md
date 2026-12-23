---
name: factory-spec
description: Software factory spec stage. Produces a behaviour spec with boundaries, edge cases, error flows, failure scenarios and a test matrix.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`.

1. Spawn `factory-specifier` with `invoke_subagent` with that custom agent. Give it the task, the run directory and the
   absolute path of the spec template: `templates/spec-template.md` in the run directory
   (`run stage start` puts it there).
2. Check `spec/SPEC.md`: it has a `## Summary` of 3 to 5 bullets right after the title, every section is
   filled, and every behaviour has a row in the test matrix.
3. If there are open questions and the run is attended, ask the user, then have the specifier fold the
   answers in. Unattended with open questions: end the stage `fail` with the questions as the note.
4. If the spec lists more than one slice: `factoryctl run set slices=<n>`.
5. End the stage `ok`. A human gate follows when the config asks for one.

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

