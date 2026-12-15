# Factory charter

Human-owned. Agents read this first and never edit it. **If this charter does not cover
something, the answer is stop and ask.**

## Purpose

A software factory for Claude Code and Google Antigravity. It runs a task or GitHub issue through triage, an architecture debate when warranted, a behaviour spec, test-first implementation in a Docker sandbox, independent verification and a draft pull request. Humans approve designs and merge; the factory never merges.

## Tier: greenfield

| Tier | Meaning |
| --- | --- |
| `revival` | Unlaunched migration. Widest autonomy. |
| `greenfield` | New product, no users depending on it. |
| `oss` | Others depend on public behaviour. Specs need approval. |
| `client-production` | Real users and real money. Narrowest autonomy. |

## Protected paths (never change without explicit approval)

- `LICENSE`
- `package-lock.json`

## Load-bearing paths (get a second, adversarial review)

- `core/factoryctl/lib/run.mjs`
- `core/factoryctl/lib/hook.mjs`
- `core/factoryctl/lib/quality.mjs`
- `core/factoryctl/lib/claim.mjs`

## What the factory may do unattended

- Bug fixes with a clear expected behaviour.
- Changes inside an existing interface contract.
- Tests and documentation.

## What always needs a human first

- New public interfaces, data model changes, new external dependencies.
- Anything touching authentication, payments, personal data or data deletion.

## Repository rules

- `dist/` is generated: run `npm run build` and commit the result with the source change.
- Files under `core/factoryctl/dashboard/` are plain browser JavaScript with no dependencies and no build step. Escape everything inserted into the page.
- Model prices live only in `core/factoryctl/lib/pricing.mjs`.
- `npm run test:e2e` and `npm run validate` need Docker-in-Docker and the `claude` and `agy` CLIs, so the human runs them before merging; they are not factory gates.

## Test condition

Required gates: types (a `node --check` syntax pass over the JavaScript), test (`npm test`) and build (`npm run build`). Every behaviour in the spec has a test that fails without the change. Audit runs only with `gates deep`.

## Stop conditions

- Stop when the required gates are green and the independent verifier accepts the change. Stop and ask when the task is ambiguous or the charter does not cover it.
- Stop when 3 pull requests are waiting for review.
- Never weaken or delete an existing test to make a gate pass.
- Never merge. A human merges every pull request.
