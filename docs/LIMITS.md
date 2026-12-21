# Limits

- **Hooks are guardrails.** Command matching can be evaded. Branch protection is the enforcement.
- **Some rules are instructions only.** The orchestrator is told not to record verdicts itself and not
  to describe the implementation to the verifier. Code checks that evidence exists, not who wrote it.
- **The sandbox isolates test runs, not the agent.** Claude Code and Antigravity run on your machine
  with the permissions you gave them.
- **Run state is local.** `.factory/runs/` is not committed. A run parked on an ephemeral CI or cloud
  machine cannot be resumed elsewhere; `revise` can rebuild a run from its PR.
- **No issue trigger in Claude routines.** Use the GitHub Action or a schedule.
- **Unattended runs cost money** and read issue text written by strangers. The workflows allow only
  `node`, `git` and `gh` shell commands, but `node` can run arbitrary code. Use them only on
  repositories where you trust who can open issues, or on disposable runners with scoped tokens.
- **`dashboard.resume_command` is run when you click Approve.** Check it in repositories you did not set up.
  `factoryctl dashboard --all` runs it only where that repository's config sets `dashboard.allow_resume: true`.
- **Linux:** the sandbox runs as root, so files it creates in the worktree are root-owned.
- Sandbox templates for Python, Go, Rust and Java have not been exercised end to end; Node has.
- **Permission prompts are frequent.** The plugin cannot grant itself permissions, so each factoryctl
  call and shell experiment may ask you. Agents are told to avoid compound commands. To cut prompts,
  you can allow `node <plugin>/bin/factoryctl.mjs` in your own settings; gate approvals still ask.
- **The dependency audit is not part of the pipeline.** It runs only with `gates deep` and needs
  network access.
- **Follow-up work is not tracked.** Bugs deferred during a run appear in the spec and PR text only.
- **Not yet exercised with live agents:** GitHub issues and PRs, unattended runs, GitHub Actions and
  any Antigravity pipeline. Attended Claude Code runs on a Node project have been.
- **Cost figures are estimates and can be low.** `factoryctl cost` prices the tokens found in Claude Code's
  transcripts at list prices. Checked on two finished runs, it came out 23% and 4% below Claude Code's own
  session totals. Part of the gap is subagents that logged a stop event but left no transcript on disk;
  those runs show `coverage: partial`. The last messages of the orchestrator are not counted until
  another event arrives in the run. Antigravity writes no transcripts, so it has no cost data. On a
  subscription the figure shows relative spend, not what you are billed.
