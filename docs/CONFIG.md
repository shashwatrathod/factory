# Configuration

`.factory/factory.yaml` is merged over [the defaults](../src/templates/factory.default.yaml).
Maps merge key by key; lists are replaced. `factoryctl config resolve` prints the result.

| Key | Meaning |
| --- | --- |
| `tier` | `revival`, `greenfield`, `oss`, `client-production` |
| `models.deep` / `models.fast` | Claude model for thinking and for building (Antigravity uses `pro`/`flash`) |
| `execution.mode` | `docker`, `auto` (Docker if present, else host), `host` |
| `execution.network_during_tests` | default `false` |
| `execution.enforce` | block bare host runs of gate commands |
| `gates.commands` | shell command per gate name. Put coverage thresholds inside the command |
| `gates.required` | a required gate with no command is `MISCONFIGURED` and stops the run |
| `gates.fast/full/deep` | which gates each level runs |
| `sandbox.deps_command` | installs dependencies, with network, into `sandbox.cache_paths` |
| `limits.review_queue_max` | refuse new work when this many PRs wait |
| `limits.max_diff_lines` | non-test changed lines per run |
| `stop_conditions` | any of the five in the defaults; remove one to turn it off |
| `paths.protected` / `load_bearing` / `tests` | globs |
| `dashboard.port` / `resume_command` | `[]` disables headless resume |

## Changing the pipeline

List only the stages you change. Listed order wins.

```yaml
pipeline:
  - { id: critique, skill: verify, enabled: false }       # no second reviewer
```

```yaml
pipeline:
  - { id: spec, skill: spec, gate: human }                # always approve specs
  - { id: threat-model, skill: threat-model }             # your own skill, right after spec
```

```yaml
pipeline:
  - { id: architect, skill: architect, debate: { proposers: 2, rounds: 3 } }
  - { id: implement, skill: implement, loop: { max_iterations: 6 } }
```

A custom stage's `skill` is a repository skill in `.claude/skills/` or `.agents/skills/`.

- `when`: `always`, `arch_needed`, `load_bearing_touched`, `tier>=<tier>`, `issue_label:<name>`
- `gate`: `auto`, `human`, or `{ human_if: [<conditions>] }`

The `pr` stage cannot be removed, made conditional, or lose `gate: human_pr`.

## Services for tests

Rename `.factory/sandbox/compose.yaml.example` to `compose.yaml`. Keep the network `internal: true`.
