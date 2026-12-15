#!/usr/bin/env bash
# End-to-end checks against the built plugin, with real Docker, in disposable repositories.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CTL="$ROOT/dist/claude/bin/factoryctl.mjs"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
export FACTORY_HOME="$TMP/factory-home"
pass=0 fail=0
ok()   { echo "  ok    $1"; pass=$((pass+1)); }
bad()  { echo "  FAIL  $1"; fail=$((fail+1)); }
expect() { if grep -q -- "$2" <<<"$3"; then ok "$1"; else bad "$1"; echo "$3" | tail -15; fi; }
ctl() { node "$CTL" "$@" 2>&1; }

docker info >/dev/null 2>&1 || { echo "Docker is not running"; exit 1; }

cp -R "$ROOT/examples/todo-api" "$TMP/app" && cd "$TMP/app" || exit 1
git init -q -b main && git add -A && git -c user.name=e2e -c user.email=e2e@example.com commit -qm init

expect "init-scan detects node"       '"stack": "node"'  "$(ctl init-scan)"
expect "init-write creates config"    '.factory/factory.yaml' "$(ctl init-write --answers '{"purpose":"demo"}')"
expect "doctor passes"                'ok    gate command: test' "$(ctl doctor)"
expect "gates are GREEN in Docker"    'status=GREEN .*exec=docker' "$(ctl gates full)"
expect "second build is cached"       '"cached": true' "$(ctl sandbox build)"
expect "tests have no network"        'NONET' "$(ctl sandbox exec -- "node -e \"fetch('https://example.com').then(()=>console.log('ONLINE'),()=>console.log('NONET'))\"")"

cp src/app.js "$TMP/app.js.bak"; echo 'syntax error (' >> src/app.js
expect "broken code is RED"           'status=RED' "$(ctl gates full)"
cp "$TMP/app.js.bak" src/app.js

cp .factory/factory.yaml "$TMP/factory.yaml.bak"
sed -i.tmp 's/^ *test: npm test$/    test: ""/' .factory/factory.yaml && rm .factory/factory.yaml.tmp
expect "missing test command"         'status=MISCONFIGURED' "$(ctl gates full)"
cp "$TMP/factory.yaml.bak" .factory/factory.yaml
expect "Docker unavailable fails closed" 'status=MISCONFIGURED' "$(DOCKER_HOST=tcp://127.0.0.1:1 ctl gates full)"

hook() { echo "{\"cwd\":\"$PWD\",\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"$1\"}}" | node "$CTL" hook PreToolUse 2>&1; echo "exit=$?"; }
expect "hook blocks gh pr merge"      'exit=2' "$(hook 'gh pr merge 1')"
expect "hook blocks force push"       'exit=2' "$(hook 'git push --force origin x')"
expect "hook blocks charter edits"    'exit=2' "$(hook 'sed -i s/a/b/ docs/factory/CHARTER.md')"
expect "hook allows normal commands"  'exit=0' "$(hook 'git status')"

# Claim race: two clones of one remote, the same issue.
git add -A && git -c user.name=e2e -c user.email=e2e@example.com commit -qm factory
git init -q --bare -b main "$TMP/origin.git" && git remote add origin "$TMP/origin.git" && git push -q origin main 2>/dev/null
claim_in() {
  git clone -q "$TMP/origin.git" "$TMP/$1" && cd "$TMP/$1" || exit 1
  git config user.name "$1"; git config user.email "$1@example.com"
  mkdir -p .factory/runs/r-$1
  node -e '
    const fs=require("fs"); const [id,base]=process.argv.slice(1);
    fs.writeFileSync(`.factory/runs/${id}/run.json`, JSON.stringify({id,task:"t",issue:7,status:"running",base,stages:[],created:""}));
  ' "r-$1" "$(git rev-parse HEAD)"
  ctl claim --run "r-$1"
}
a="$(claim_in one)"; b="$(claim_in two)"
expect "first claim wins"             '"branch": "factory/7"' "$a"
expect "second claim loses"           'another run holds the claim' "$b"

cd "$TMP/app" && ctl sandbox clean >/dev/null
for v in $(docker volume ls -q --filter name=factory-app-); do docker volume rm "$v" >/dev/null 2>&1; done
echo; echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
