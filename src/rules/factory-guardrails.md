---
trigger: model_decision
description: Guardrails for repositories that use the software factory (they contain a .factory/ folder).
---
In a repository with a `.factory/` folder:

- Read the charter before changing code; if it does not cover the task, stop and ask. `factoryctl config paths`
  prints where it is (`.factory/CHARTER.md`; older setups keep it under `docs/`).
- Never merge, approve or mark a pull request ready. Never force push or push to the default branch.
- Never edit the charter, `.factory/factory.yaml` or `.factory/.gitignore` unless asked directly.
- Never delete `.factory/` or run `git clean` with `-x` or `-X`: private factory files have no other copy.
- Quote `FACTORY_GATES:` lines exactly and never claim a gate passed without one.
- Never weaken an existing test to make it pass.
- Change run state only through factoryctl. Never approve a gate on the user's behalf.
