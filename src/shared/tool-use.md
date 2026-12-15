## Using tools without stalling the human

A shell command can stop the whole run to ask the user for permission. Keep that rare.

- Read and search files with your file tools, not with `cat`, `grep` or shell loops.
- One plain command per call: no shell variables, loops, heredocs or `cd … &&`. Use `git -C <dir>`.
- Write the factoryctl command out in full every time.
- Create and change files with your edit tools, not with redirects or scripts.
- Experiment only when a decision depends on the answer: one script, run once, inside the sandbox.
