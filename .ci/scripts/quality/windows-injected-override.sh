#!/usr/bin/env bash
# A step of ci-windows.yml, whose shell carries REDIACC_AGENT: an override that a call below it adds is refused. Runs in Git Bash from the root of the checkout.
set -euo pipefail

# The chain from inside a nested call like the one below: Git Bash can end the shell in between, and then the walk ends below this shell.
NESTED=$(bash -c "REDIACC_ALLOW_GRAND_REPO='*' node -e 'require(\"node:child_process\").spawnSync(\"renet\", [\"process-ancestry\", \"--pid\", String(process.pid), \"--keys\", \"REDIACC_AGENT,REDIACC_ALLOW_GRAND_REPO\"], { stdio: \"inherit\" })'")
echo "$NESTED" | jq -c .
echo "$NESTED" | jq -e '.ancestors[0].env.REDIACC_ALLOW_GRAND_REPO == "*"' >/dev/null || {
    echo "the nested call does not show the override"
    exit 1
}
RDC="node packages/cli/dist/cli-bundle.cjs"
OUT=$(bash -c "REDIACC_ALLOW_GRAND_REPO='*' $RDC --config winguard term connect guard-probe -c 'echo reached'" 2>&1) && {
    echo "injected override was honored"
    exit 1
}
echo "$OUT"
# Both override refusals (verified-ancestry and unverifiable-origin) name the machine and say the override is not accepted.
PLAIN=$(tr -d '\134' <<<"$OUT")
grep -qF 'Direct machine access to "guard-probe"' <<<"$PLAIN" || {
    echo "no machine-access refusal"
    exit 1
}
grep -qE "not accepted|origin could not be verified" <<<"$OUT" || {
    echo "refusal did not reject the injected override"
    exit 1
}
