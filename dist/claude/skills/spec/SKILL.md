---
name: spec
description: Software factory spec stage. Produces a behaviour spec with boundaries, edge cases, error flows, failure scenarios and a test matrix.
---
Run factoryctl as: `node "${CLAUDE_PLUGIN_ROOT}/bin/factoryctl.mjs"`.

1. Spawn `factory:factory-specifier` with the Agent tool (`subagent_type` as named, `model` from `run next` when given). Give it the task, the run directory and the
   absolute path of the spec template: `templates/spec-template.md` in the run directory
   (`run stage start` puts it there).
2. Check `spec/SPEC.md`: it has a `## Summary` of 3 to 5 bullets right after the title, every section is
   filled, and every behaviour has a row in the test matrix.
3. If there are open questions and the run is attended, ask the user, then have the specifier fold the
   answers in. Unattended with open questions: end the stage `fail` with the questions as the note.
4. If the spec lists more than one slice: `factoryctl run set slices=<n>`.
5. End the stage `ok`. A human gate follows when the config asks for one.

## Documents

`factoryctl run next` may give `documents` (`format`, `locations` and, for architect and spec, `outputs`). Pass it on to
every agent you spawn. Without it, write and read Markdown as described above.

- Write the files listed in `documents.outputs` (paths in the run directory) and read them back. Where they are not
  given, read the run's documents as they are: the design is `arch/ARCHITECTURE.md`, or `arch/ARCHITECTURE.html` when
  there is no Markdown.
- Read the repository's architecture documents in the folders of `documents.locations` (relative to the repository root).
- A `.html` file says the same as the Markdown of the same name. In it use relative links only, never links that
  start with `/`, and no browser storage or cookies.
- With `format` `html`, `arch/ARCHITECTURE.html` stands alone and must open with an HTML comment holding `## Summary`
  and its 3 to 5 bullets, each at the start of a line. `spec/SPEC.md` and `arch/ADR.md` stay in Markdown.

