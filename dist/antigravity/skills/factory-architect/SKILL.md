---
name: factory-architect
description: Software factory architecture stage. Decides whether a design discussion is needed and, if so, runs a debate between competing approaches.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`. Spawn agents with `invoke_subagent` with that custom agent, using the model from `run next`.
All paths below are inside the run directory.

## 1. Decide

Spawn `factory-architect` with task "decide". Read `arch/decision.md` and record it:
`factoryctl run set arch_needed=true|false` (a `--arch`/`--no-arch` override wins automatically).
Tell the user the decision and why in two sentences. If they disagree, follow them.
If not needed, end the stage `ok`. Done.

## 2. Propose

Spawn `debate.proposers` copies of `factory-proposer` **in parallel**, each with one lens and
one output file `arch/approach-<n>.md`:

1. Simplest thing that works, reusing existing patterns.
2. Robustness and scale: failure isolation, growth, operability.
3. A different paradigm: another data or control-flow shape.
4. and beyond: security first; cost first; developer experience first.

Give each the absolute path of the approach template: `templates/approach-template.md` in the run
directory (`run stage start` puts it there).

## 3. Debate

For round 2 up to `debate.rounds`: spawn the proposers again, in parallel, each with its own lens, its
own file and the paths of the **others'** files. Output: `arch/critique-<n>.md` (later rounds overwrite
it with the updated position). Agents cannot talk to each other; the files are the conversation.

## 4. Synthesize

Spawn `factory-architect` with task "synthesize". Check that the files in `documents.outputs`
(without `documents`: `arch/ARCHITECTURE.md` and `arch/ADR.md`) exist and that each starts with a `## Summary`
of 3 to 5 bullets (the board shows the first one; HTML is covered under Documents below), then end the stage
`ok`. The human gate follows.

## Revising after feedback

When the stage comes back with `feedback`, do not repeat the debate. Spawn the architect with task
"revise" and the feedback. Re-run proposers only if the feedback asks for a new direction.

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

