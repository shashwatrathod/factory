---
name: tune
description: Review software factory metrics and propose changes to the charter or configuration. Proposes only.
disable-model-invocation: true
---
Run factoryctl as: `node "${CLAUDE_PLUGIN_ROOT}/bin/factoryctl.mjs"`.

From the run records in `.factory/runs/*/` and merged or closed factory PRs, report: runs by outcome,
gate failure rate, verifier rejection rate, stop conditions hit, time PRs waited for review, and runs
that needed revision. Then propose specific edits to the charter or the configuration (the files named by
`charter` and `config` in `factoryctl config paths`), each tied to evidence, including limits that could be
loosened or tightened. Do not edit either file. A factory that rewrites its own constraints has none.
