---
name: resume
description: Resume a parked or interrupted software factory run.
argument-hint: "<run-id> [--unattended]"
manual: true
---
Run factoryctl as: `{{CTL}}`. Arguments: `$ARGUMENTS`

1. With no run id, show `factoryctl run list` and ask which one.
2. `factoryctl run use <id>`, then `factoryctl run show`.
3. If it is `blocked`, explain the reason and stop. Only when the user has fixed the cause and asks you
   to retry: `factoryctl run retry` (the harness asks them to confirm).
4. Follow the **Loop**, **Delegating** and **Finish** sections of the factory `run` skill
   at
   `{{SKILL_FILE:run}}`. Read it first. Do not create a new run.
