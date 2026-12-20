---
name: dashboard
description: Start the live software factory dashboard in the browser.
manual: true
---
Run factoryctl as: `{{CTL}}`.

Start `factoryctl dashboard` in the background (add `--port <n>` if asked or the port is taken).
<!-- harness:claude -->
Use Bash with `run_in_background: true`.
<!-- /harness -->
<!-- harness:antigravity -->
Use `run_command` as an asynchronous command.
<!-- /harness -->
Read the URL it prints (it is also in `.factory/dashboard.json`) and give it to the user, including the
`?t=` token: the URL opens the board. The classic page stays at `index.html` on the same URL
(`/index.html?t=<token>`; the board header links to it). It listens on localhost only. The server stops when this session's background task stops;
`factoryctl dashboard` in a normal terminal keeps it running.

To see every registered repository on one page, start `factoryctl dashboard --all` instead (same URL form, no
repository config is read; `factoryctl projects add` registers a repository). It serves the board only, with a
project switcher and an All projects view: the classic page is single-project only and is not served there.
