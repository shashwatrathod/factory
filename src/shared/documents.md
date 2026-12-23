## Documents

`factoryctl run next` may give `documents` (`format`, `locations` and, for architect and spec, `outputs`). Pass it on to
every agent you spawn. Without it, write and read Markdown as described above.

- Write the files listed in `documents.outputs` (paths in the run directory) and read them back. Where they are not
  given, read the run's documents as they are: the design is `arch/ARCHITECTURE.md`, or `arch/ARCHITECTURE.html` when
  there is no Markdown.
- Read the repository's architecture documents in the folders of `documents.locations` (relative to the repository root).
- A `.html` file says the same as the Markdown of the same name. In it use relative links only, never links that
  start with `/`, and no browser storage or cookies.
- With `format` `html`, `arch/ARCHITECTURE.html` stands alone and must open with an HTML comment holding `## Summary`
  and its 3 to 5 bullets, each at the start of a line. `spec/SPEC.md` and `arch/ADR.md` stay in Markdown.
