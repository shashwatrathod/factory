---
name: factory-resume
description: Resume a parked or interrupted software factory run.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`. Arguments: `$ARGUMENTS`

1. With no run id, show `factoryctl run list` and ask which one.
2. `factoryctl run use <id>`, then `factoryctl run show`.
3. If it is `blocked`, explain the reason and stop. Only when the user has fixed the cause and asks you
   to retry: `factoryctl run retry` (the harness asks them to confirm).
4. Follow the **Loop**, **Delegating** and **Finish** sections of the factory `run` skill
   at
   `<SKILL_DIR>/../factory-run/SKILL.md`. Read it first. Do not create a new run.
