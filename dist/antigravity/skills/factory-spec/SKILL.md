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
