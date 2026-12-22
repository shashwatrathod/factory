# Software Factory plugin

Runs a task or GitHub issue through triage, architecture debate, behaviour spec, test-first
implementation in a Docker sandbox, independent verification and a draft pull request. You approve
designs and merge. Start with the factory `init` command in a repository, then `run`.

The factory keeps its files in `.factory/`. By default they are private: Git ignores them, and they have no history or
backup. Team mode commits the policy files.

Needs Node 20+, git, Docker (or host mode) and `gh`. This folder is generated; see the source
repository for documentation.
