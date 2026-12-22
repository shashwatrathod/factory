---
name: factory-dashboard
description: Start the live software factory dashboard in the browser.
---
> `<SKILL_DIR>` is the absolute path of the directory containing this SKILL.md. Replace it before running a command.
> Where this says `$ARGUMENTS`, use the text the user typed after the command.

Run factoryctl as: `node "<SKILL_DIR>/../../bin/factoryctl.mjs"`.

Start `factoryctl dashboard` in the background (add `--port <n>` if asked or the port is taken).
Use `run_command` as an asynchronous command.
Read the URL it prints (it is also in `.factory/dashboard.json`) and give it to the user, including the
`?t=` token: the URL opens Runs. The sidebar also has Inbox (what needs the user) and Agents (a time lane per
working agent); clicking a run opens its panel, with approve and request changes. It listens on localhost only. The server stops when this session's background task stops;
`factoryctl dashboard` in a normal terminal keeps it running.

To see every registered repository on one page, start `factoryctl dashboard --all` instead (same URL form, no
repository config is read; `factoryctl projects add` registers a repository). It serves the same page, with a
project switcher and an All projects view. `.factory/dashboard.json` is written in single-project only mode;
`--all` writes none.
