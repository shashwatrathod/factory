---
name: monitor
description: Periodic software factory health sweep of the default branch and recent runs. Reports findings and proposes issues.
argument-hint: "[--unattended]"
manual: true
---
Run factoryctl as: `{{CTL}}`.

1. `factoryctl run sync`, `factoryctl doctor`, and `factoryctl gates deep` on the default branch.
2. Look through recent runs (`factoryctl run list`) for blocked or failed ones and repeated causes.
3. Report findings, most serious first, each with its evidence.
4. Draft one issue per finding. Attended: create them only after the user says yes. Unattended: create
   at most 3, skipping any that duplicate an open issue, and say what you left out.
