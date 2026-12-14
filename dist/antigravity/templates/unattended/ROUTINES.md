# Unattended factory runs

Unattended runs never approve their own gates and never merge. They park at a human gate,
post what needs approval, and stop.

## Claude Code routines

Routines have no trigger for new issues, so triage polls on a schedule. Create them at
claude.ai/code/routines and make sure the factory plugin is enabled for the repository.

| Routine | Trigger | Prompt |
| --- | --- | --- |
| Triage | hourly | `/factory:triage --sweep --unattended` |
| Implement | every few hours | `/factory:run --next --unattended` |
| Revise | pull request review | `/factory:revise --unattended` |

## GitHub Actions

`factory-triage.yml` and `factory-pr.yml` need the secret `ANTHROPIC_API_KEY` and the
repository variable `FACTORY_PLUGIN_REPO`.

## Local cron

`scripts/factory-headless.sh` runs one queue item on this machine.

## Antigravity

Run `agy -p "/factory-run --next --unattended" --mode accept-edits` from cron, or use the
same text as the prompt of an Antigravity Automation.

## Sandbox in the cloud

With `execution.mode: docker`, a machine without Docker reports `MISCONFIGURED` and stops.
That is intentional. Set `execution.mode: host` yourself only if the cloud machine is
disposable.
