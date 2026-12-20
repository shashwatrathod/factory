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
