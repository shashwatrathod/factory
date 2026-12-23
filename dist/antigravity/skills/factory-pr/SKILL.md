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

The PR body is written from the Markdown documents: the spec in it is `spec/SPEC.md`, never the HTML.

## Documents

`factoryctl run next` may give `documents` (`format`, `locations`, `outputs` for architect and spec, and `design` once
the architecture gate is approved). Pass it on to every agent you spawn. Without it, write and read Markdown.

- Write the files listed in `documents.outputs` (paths in the run directory) and read them back.
- Which file is the design: `documents.design` when given; it was approved, so read that one and no other. Otherwise,
  with `format` `html`,
  `arch/ARCHITECTURE.html` is the design, even if an `arch/ARCHITECTURE.md` exists (that one is left over and was not
  approved: delete it after carrying anything still current into the HTML). In the other formats the design is
  `arch/ARCHITECTURE.md`.
- Read the repository's architecture documents in the folders of `documents.locations` (relative to the repository root).
- A `.html` file says the same as the Markdown of the same name. In it use relative links only, never links that
  start with `/`, and no browser storage or cookies.
- With `format` `html`, `arch/ARCHITECTURE.html` stands alone and must open with an HTML comment holding `## Summary`
  and its 3 to 5 bullets, each at the start of a line. `spec/SPEC.md` and `arch/ADR.md` stay in Markdown.

