---
name: factory-pr
description: Software factory pull request stage. Pushes the branch and opens a draft pull request with the evidence. Never merges.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`.

1. `factoryctl diff`, then confirm the worktree is committed (`git -C <worktree> status --porcelain`).
2. Write `pr-body.md` in the run directory from `templates/pr-template.md` in the run directory. Every claim
   comes from a run artifact. Quote gate lines exactly. Start it with a `## Summary` of 3 to 5 bullets
   (the board shows the first one).
   If `factoryctl config paths` says the mode is `private`, the decision record (`adr` in `factoryctl run show`)
   is not on the branch and reviewers cannot open it: put its text in the PR body under Design, with no link or path.
3. If there is no `origin` remote or `gh` is not authenticated: do not push. Record
   `factoryctl run set pr=local:<branch>`, tell the user, and end the stage `ok`.
4. Otherwise push only the run branch: `git -C <worktree> push -u origin <branch>`, then
   `gh pr create --draft --head <branch> --base <base_branch> --title "<title>" --body-file <pr-body.md>`.
5. `factoryctl run set pr=<url>`. For an issue, replace the in-progress label with
   `factory:awaiting-review`.
6. End the stage `ok`.

Never merge, never mark the PR ready, never approve it. The human does that.
