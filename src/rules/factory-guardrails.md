---
trigger: model_decision
description: Guardrails for repositories that use the software factory (they contain .factory/factory.yaml).
---
In a repository with `.factory/factory.yaml`:

- Never merge, approve or mark a pull request ready. Never force push or push to the default branch.
- Never edit `docs/factory/CHARTER.md` or `.factory/factory.yaml` unless asked directly.
- Quote `FACTORY_GATES:` lines exactly and never claim a gate passed without one.
- Never weaken an existing test to make it pass.
- Change run state only through factoryctl. Never approve a gate on the user's behalf.
