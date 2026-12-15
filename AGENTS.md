<!-- factory:begin -->
## Software factory

This repository runs a software factory (tier: greenfield).

- Policy: `docs/factory/CHARTER.md` (human-owned). Configuration: `.factory/factory.yaml`.
- Architecture decisions: `docs/factory/decisions/`.
- Pipeline: triage → architect (with your approval when a design is needed) → spec → implement → verify → draft PR → human review.
- Start work with the factory's `run` command; see status with `status`.

Rules for any agent working here:

1. Read the charter before changing code. If it does not cover the task, stop and ask.
2. Never merge, approve or mark a pull request ready. Never force push or push to the default branch.
3. Never edit the charter or `.factory/factory.yaml` unless the user asks for that edit directly.
4. Quote `FACTORY_GATES:` lines exactly. Never summarise a gate result as passing without one.
5. Never weaken an existing test to make it pass.
6. Run tests in the factory sandbox, not directly on the host.
<!-- factory:end -->
