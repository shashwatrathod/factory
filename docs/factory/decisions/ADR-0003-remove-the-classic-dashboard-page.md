# ADR: Remove the classic dashboard page

## Summary
- The classic page (`index.html`, `app.js`, `styles.css`) is removed. The board at `/` is the only page.
- What only the classic page showed moved into the board first: older runs, the full task text, the pipeline, the run's facts and the running containers.
- `markdown.js` stays and is served in both modes, so documents also render under `dashboard --all`.
- This replaces the classic-page part of ADR-0002. The rest of ADR-0002 stands.

## Status

Accepted: a human approved removing the classic view with the redesign of the dashboard.

## Context

ADR-0002 added the board beside the classic page and kept the classic files byte-identical. Two pages meant two
places to maintain, and the redesign has no use for the old one.

## Decision

Delete the three classic files and their static routes. Narrow the hash test (B-65) to `markdown.js`. No API route or
field changes: older runs come from `GET <apiBase>/runs` and containers from `GET <apiBase>/sandbox`.

## Consequences

- `/index.html`, `/app.js` and `/styles.css` answer 404. A bookmark of the classic page no longer works.
- Rolling back means reverting the change; no stored data is involved.
- The Log tab still offers only `logs/*.log` files. Other files in `logs/` cannot be opened from the dashboard until
  a human decides whether the test that pins this may change.
