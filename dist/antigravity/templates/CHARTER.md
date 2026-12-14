# Factory charter

Human-owned. Agents read this first and never edit it. **If this charter does not cover
something, the answer is stop and ask.**

## Purpose

{{purpose}}

## Tier: {{tier}}

| Tier | Meaning |
| --- | --- |
| `revival` | Unlaunched migration. Widest autonomy. |
| `greenfield` | New product, no users depending on it. |
| `oss` | Others depend on public behaviour. Specs need approval. |
| `client-production` | Real users and real money. Narrowest autonomy. |

## Protected paths (never change without explicit approval)

{{protected}}

## Load-bearing paths (get a second, adversarial review)

{{load_bearing}}

## What the factory may do unattended

- Bug fixes with a clear expected behaviour.
- Changes inside an existing interface contract.
- Tests and documentation.

## What always needs a human first

- New public interfaces, data model changes, new external dependencies.
- Anything touching authentication, payments, personal data or data deletion.

## Test condition

Required gates: {{required}}. {{test_condition}}

## Stop conditions

- {{stop_condition}}
- Stop when {{review_queue_max}} pull requests are waiting for review.
- Never weaken or delete an existing test to make a gate pass.
- Never merge. A human merges every pull request.
