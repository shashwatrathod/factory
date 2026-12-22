## Summary

- Keep all factory files in `.factory/`, private by default, with a team mode that commits the policy files.
- `.factory/.gitignore` sets the mode and Git reports it; there is no mode setting.
- A run pauses when the charter or config changes after it started, until a human accepts the change.
- Existing setups keep `docs/factory/`; nothing moves automatically.
- Private policy has no history or backup, which is accepted and documented.

## Status

Accepted: approved by a human on 2026-12-22.

## Context

Init writes the charter and decision records under `docs/factory/` and edits `AGENTS.md`, `CLAUDE.md`, `.gitignore` and
`.claude/settings.json`. The human wants the factory self-contained and private by default, with a team mode that commits some files.

Git does not report edits to ignored files, and the existing check on human-owned files reads only the worktree's diff. The
hook can miss some shell edits. Private mode therefore needs another way to notice a policy change.

## Decision

1. Both modes use `.factory/` for `CHARTER.md`, `factory.yaml`, `decisions/`, `sandbox/` and run data.
2. `.factory/.gitignore` is `*` in private mode. In team mode it ignores everything except itself and the four policy entries above,
   plus the routines file and script when unattended runs are set up. The factory asks Git which mode applies.
3. One function resolves the paths, falling back to `docs/factory/`. Guards, prompts and `doctor` use it or its list of protected files.
4. Private mode changes no shared file outside `.factory/`. Claude's safety rules go in `.claude/settings.local.json`, ignored through
   `.git/info/exclude` only if Git does not ignore it already. Claude gets its guidance at session start.
5. Team mode keeps the `AGENTS.md` block, the `CLAUDE.md` import and shared Claude settings, shown to the user first.
6. Each run keeps a copy of the charter and config. Gates, verdicts and stages from implement onwards refuse to continue when the
   live files differ. `run policy accept`, confirmed by a human, updates the copy and clears earlier gate results and verdicts.
7. New runs refuse to start without a charter and config. Guards stay on while `.factory/` exists, and stop
   agents from deleting it or running `git clean` with `-x` or `-X`.
8. New setups name decision records by run id. Team mode commits them; private mode stores them locally and puts the text in
   the pull request.
9. Unattended setup requires team mode. `init-mode team` switches from private and commits nothing. The reverse is manual.

## Consequences

- A private setup leaves nothing in `git status`, and a new runtime file cannot be committed by accident in team mode.
- A full Git clean, or a teammate's team-mode commit, can destroy private policy and decisions without a warning.
- Editing policy costs one confirmation per active run, in existing setups too.
- Prompts can no longer name a fixed charter path.
- All four load-bearing files change, and two existing tests that check the old default must change with human approval.
- An older plugin version cannot find or guard the new charter location.
- This guards against mistakes, not a hostile agent. Edits to the sandbox Dockerfile are not caught.

## Alternatives rejected

- **Git's local exclude file for `.factory/`.** It applies in every worktree, so it hides stray factory files from the diff check, and it
  must be removed when switching to team mode.
- **A mode setting in the config.** It can contradict what Git actually tracks.
- **A policy copy in `.git/factory/`.** It survives a full clean, but it is hidden state that would keep blocking agents after the factory is
  removed. It can be added later without a layout change.
- **Running each run from its pinned config.** Too many places read the config; one missed call would mix two versions.
- **Only reporting a policy change.** It relies on an agent noticing, after the gates have already used the changed config.
- **Moving existing setups automatically.** It would rewrite committed files that their owners did not ask to change.
