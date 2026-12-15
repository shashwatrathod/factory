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
- **Linux:** the sandbox runs as root, so files it creates in the worktree are root-owned.
- Sandbox templates for Python, Go, Rust and Java have not been exercised end to end; Node has.
