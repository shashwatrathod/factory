## Summary

- Show HTML documents in a sandboxed frame in the run drawer, served by the existing dashboard server.
- Pages may use scripts, local files and the internet, but cannot reach the dashboard token or API.
- Browser storage, cookies and root-absolute links do not work in displayed pages.
- A page can send out anything it can read, so readable folders are limited to the run's documents and the configured lists.

## Status

Accepted: approved by a human on 2026-12-22.

## Context

Repositories want agents to write HTML for people, either beside Markdown or instead of it, and to say where their architecture
documents are. The human requires scripts, local stylesheets and internet resources to work.

The dashboard token can approve gates. It is in the dashboard's page address and in `.factory/dashboard.json`. The server currently
serves run files only as plain text, and its content policy blocks internet resources.

This builds on the self-contained layout from run 20261222-214046, including its path lookup and policy check.

## Decision

1. **Isolation.** A dedicated page route on the existing server sends a `sandbox` content policy without `allow-same-origin` on every response.
   The frame has a `sandbox` attribute too. The dashboard's own policy is unchanged.
2. **File access.** The page address contains a per-run key derived one-way from the token. It opens only the page route. It can read the
   run's `arch/` and `spec/` folders and the configured folders, after resolving real paths, and only web file types.
3. **Configuration.** `documents.format` is `markdown` (default), `markdown+html` or `html`. `documents.locations` lists the repository's
   architecture documents, and `documents.assets` lists more folders pages may load from. The repository root, `.git` and `.factory` are refused.
4. **Source of truth.** An HTML version is found by its matching file name. With `markdown+html`, the Markdown is approved and binding.
   With `html`, the architecture document is HTML only; the spec and decision record keep a Markdown file.
5. **Approvals.** The gate POST accepts the token only in the `x-factory-token` header. The drawer sends the version it displayed, and the
   server refuses the decision if the document or its HTML version has changed.

## Consequences

- Repositories that use only Markdown see no change in their documents.
- Pages that need `localStorage`, cookies or links starting with `/` do not work as they are. Supporting storage would need a separate page server.
- Internet access lets a page send out what it can read, and lets remote scripts change a page after approval. Narrow folder lists are the
  control on the first; nothing here controls the second.
- The sandbox is the main barrier. If a bug dropped the header, a page in its own tab would share the dashboard's origin, though not its token.
  One response function and a test of every outcome reduce this risk.
- The drawer must update around the frame instead of replacing its whole content.
- `run.mjs` is load-bearing and changes, so the adversarial review runs.
- Unit tests can check only headers and paths. A person must check the isolation in real browsers before merging.

## Alternatives rejected

- **A second, token-free page server (approach 2).** It is a real second barrier, and the base to use if pages need storage. Rejected for now because it adds a
  port, a listener and a new failure mode.
- **Snapshots opened in their own tab (approach 3).** Pages would not be shown in the drawer, files requested at runtime could be missed, and internet
  content still would not be frozen. Its check for changed documents was kept.
- **A generated Markdown pointer for HTML-only documents (approach 3).** A spec recovered from a pull request would contain only the pointer.
- **Blocking scripts, plain `http` or some file types.** This contradicts the human's direction.
