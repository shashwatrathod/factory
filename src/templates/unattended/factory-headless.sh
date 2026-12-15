#!/usr/bin/env bash
# Runs the next ready issue without a human present. Example crontab line:
#   0 */3 * * * /path/to/repo/scripts/factory-headless.sh >> /tmp/factory.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
exec claude -p "/factory:run --next --unattended" \
  --permission-mode acceptEdits \
  --allowedTools "Bash(node:*),Bash(git:*),Bash(gh:*),Read,Grep,Glob,Edit,Write,Agent,Skill"
