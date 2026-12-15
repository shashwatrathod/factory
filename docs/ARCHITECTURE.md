# Architecture

## Three layers

| Layer | Lives in | Responsibility |
| --- | --- | --- |
| Judgment | skills and agents (`src/`) | Triage, design, spec, code, review |
| State and enforcement | `factoryctl` (`core/`) | Stage order, gates, verdicts, stop conditions, sandbox |
| Policy | the target repo (`CHARTER.md`, `factory.yaml`) | What may be done, by whom, with what evidence |

The orchestrator skill asks `factoryctl run next` what to do. It cannot mark `implement` done unless
the last full gate run is GREEN, `verify` done without a recorded ACCEPT, or `verify` ACCEPT without
a passing revert-check.

## Ideas taken from addyosmani/factory

Default-deny charter, a gate verdict line nobody may paraphrase, a verifier that did not write the
code, a revert check, a hard review-queue limit, a deterministic claim branch, and no auto-merge.

## What differs

- A plugin installed once, with `init` per repo, instead of copied files.
- Claude Code and Antigravity built from one source.
- An architecture stage with parallel proposers, a debate round and a human gate.
- Behaviour specs with error flows and failure scenarios, traced to tests.
- Gates run in Docker without network access.
- The pipeline is data and can be changed per repo.
- A local dashboard that can approve gates.
- The revert check is a command, not an instruction to an agent.

## State

`.factory/runs/<id>/` (gitignored): `run.json`, `events.jsonl`, `arch/`, `spec/`, `gates/`, `logs/`.
Approved decisions are committed to `docs/factory/decisions/`, and the PR body carries the spec and
evidence, so what matters survives the machine.
