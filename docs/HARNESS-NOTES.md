# Harness notes

Checked December 2026 against Claude Code 2.1.347 and Antigravity CLI 1.5.30.

| Topic | Claude Code | Antigravity |
| --- | --- | --- |
| Manifest | `.claude-plugin/plugin.json` | `plugin.json` |
| Command names | `/factory:run` | `/factory-run` (no namespace, so the build prefixes) |
| Agent names | `factory:factory-verifier` | `factory-verifier` |
| Agent models | `opus` / `sonnet`, overridable per call | `pro` / `flash`, fixed in frontmatter |
| Plugin path in skills | `${CLAUDE_PLUGIN_ROOT}` | none; relative to the skill directory |
| Hooks file | `hooks/hooks.json` | `hooks.json`, named groups, cwd is the plugin root |
| Blocking a tool | exit 2 | exit 0 with `{"decision":"deny"}`; errors fail open |
| Asking the user | `permissionDecision: ask` | `decision: force_ask` |
| Subagent start/stop hooks | yes | none, so the dashboard agent lane stays empty |
| Headless | `claude -p` | `agy -p "…" --mode accept-edits` |
| Plugin rules folder | no (guardrails live in skills and `AGENTS.md`) | yes |

## Differences from the plan

- The sandbox uses `docker run`; compose is used only when a repo adds `compose.yaml`.
- The dashboard has its own small escaping Markdown renderer instead of a vendored library.
- Config is validated in code; there is no separate JSON schema file.

## Verified

- Unit tests, and Docker end-to-end tests with a Node project.
- Both builds pass their harness validator.
- Headless Claude Code, live: the plugin loads, skills call their agents, Sonnet and Opus are both
  used, triage refused a task the charter did not allow, and the architect decided a bug fix needed
  no design.
- Dashboard: approving a gate in a real (headless) browser.

## Not yet verified

- A live run past the start of the spec stage (the second test run hit a usage limit), so agent
  behaviour in implement, verify, critique, PR and revise is untested.
- The live architecture debate and an attended human gate.
- Any run in Antigravity. Check there: parallel proposers and asynchronous `gate wait`.
- The GitHub Actions templates.

Headless note: compound shell commands with variables or heredocs are refused by Claude Code's
permission check. The agents recover, and the `run` skill asks for the full command each time.
