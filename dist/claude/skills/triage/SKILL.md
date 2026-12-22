---
name: triage
description: Software factory triage stage. Routes one task, or with --sweep every untriaged GitHub issue, to a queue label.
argument-hint: "[--sweep] [--unattended]"
---
Run factoryctl as: `node "${CLAUDE_PLUGIN_ROOT}/bin/factoryctl.mjs"`. Arguments: `$ARGUMENTS`

## Inside a run

Spawn `factory:factory-triager` with the Agent tool (`subagent_type` as named, `model` from `run next` when given). Give it the task (for an issue:
`gh issue view <n> --json title,body,comments,labels`), the run directory, the charter's path (the `charter`
field of `run next`, or of `factoryctl config paths`) and the factoryctl command.

Then read `triage.json`. It must carry a `summary` array of 3 to 5 strings (the board shows the first one
as the run's status line); if it is missing, ask the triager once to add it.
- `implement` or `spec`: end the stage `ok`.
- `needs-info`, `blocked`, `out-of-charter`: ask the user if attended. If they resolve it, update the
  task context and re-run triage. Otherwise end the stage `fail` with the reason as the note.

For an issue, also set the label (`factory:ready-to-implement`, `factory:ready-to-spec` or
`factory:needs-info`) and post one comment:

```
<!-- factory-handoff:v1 -->
route: …
files_expected: …
done_when: …
confidence: …
questions: …
```

## --sweep

For each open issue without any `factory:` label (`gh issue list --state open --json number,title,labels`,
at most 10 per sweep, say how many you left): spawn the triager with a temporary directory for its
`triage.json`, then apply the label and handoff comment. Do not implement anything.
