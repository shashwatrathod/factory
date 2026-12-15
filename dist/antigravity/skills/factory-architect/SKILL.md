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

Spawn `factory-architect` with task "synthesize". Check that `arch/ARCHITECTURE.md` and
`arch/ADR.md` exist and that each starts with a `## Summary` of 3 to 5 bullets (the board shows the first
one), then end the stage `ok`. The human gate follows.

## Revising after feedback

When the stage comes back with `feedback`, do not repeat the debate. Spawn the architect with task
"revise" and the feedback. Re-run proposers only if the feedback asks for a new direction.
