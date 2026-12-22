---
name: factory-init
description: Set up a software factory in the current repository (charter, config, sandbox, AGENTS.md). Run once per repository.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`.

1. `factoryctl init-scan`. It needs a git repository with at least one commit; offer to create one.
   For a new setup, ask first: private or team? The default is private.
   - **private**: everything stays in `.factory/` and Git ignores it. Teammates, CI and fresh clones see
     nothing, unattended runs are not available, and these files have no history or backup.
   - **team**: the charter, config, decisions and sandbox in `.factory/` are committed, with shared rules
     for agents.
     Before writing team mode, show the user what will change in `AGENTS.md` (a factory block),
     `CLAUDE.md` (it imports `AGENTS.md`) and `.claude/settings.json` (three deny rules), and ask.
   An existing setup keeps its mode: do not ask. To turn a private one into a team one, show the same
   changes, ask, run `factoryctl init-mode team`, and show the user the files listed in `review`.
2. Read the README and main sources briefly, then ask the user, a few questions at a time, offering
   what you detected as defaults:
   - Purpose of the repository, in a sentence or two.
   - Tier. Describe the choices with these words and no others:
     `revival` (unlaunched migration, widest autonomy), `greenfield` (new product, no users depend on
     it), `oss` (others depend on its behaviour) and `client-production` (real users and money). The
     tier goes into the charter the agents read. The one mechanical difference: at `oss` and above
     every spec needs the user's approval.
   - Protected paths (never change without approval) and load-bearing paths (extra review).
   - Test condition: the commands for types, lint, test, build and audit; which gates are required (the pipeline runs types, lint, test and build;
     audit runs only with `gates deep`, as the monitor command does, and needs network);
     anything extra ("integration tests for every endpoint", a coverage threshold inside the test command).
   - Stop condition and how many PRs may wait for review (default 3).
   - Architecture: let the architect decide per task (default) or `never`.
   - Where tests run: `docker` (default), `auto`, or `host`.
   - Whether to add unattended templates (GitHub Actions, routines, cron).
3. Save the answers as JSON and run `factoryctl init-write --answers <file>`. Keys: `mode`, `tier`, `purpose`,
   `protected_paths`, `load_bearing_paths`, `test_paths`, `commands`, `required`, `test_condition`,
   `stop_condition`, `review_queue_max`, `architecture`, `execution_mode`, `unattended`.
   `init-write` also registers the repository in `~/.factory/projects.json` for `factoryctl dashboard --all`.
4. Show what was created and any `notes`. For each `.factory-proposed` file, show the difference and let the user choose.
5. Check `.factory/sandbox/Dockerfile` against the project (runtime version, system packages) and adjust
   it. Then `factoryctl sandbox build` and `factoryctl gates full` to prove the gates run.
6. Ask before creating GitHub labels (`factoryctl labels create`), since it changes the remote repository.
7. `factoryctl doctor`. Recommend branch protection on the default branch: that, not this plugin, is
   what guarantees nothing merges without a human.
8. Team mode only: ask whether to commit the new files. Commit only if they say yes. In private mode there
   is nothing to commit.

## Using tools without stalling the human

A shell command can stop the whole run to ask the user for permission. Keep that rare.

- Read and search files with your file tools, not with `cat`, `grep` or shell loops.
- One plain command per call: no shell variables, loops, heredocs or `cd … &&`. Use `git -C <dir>`.
- Write the factoryctl command out in full every time.
- Create and change files with your edit tools, not with redirects or scripts.
- Experiment only when a decision depends on the answer: one script, run once, inside the sandbox.

