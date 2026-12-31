#!/usr/bin/env bash
# A step of ci-windows.yml: a window whose opener has ended. An agent there is told what to do, and a person without an agent is not refused. Runs in Git Bash from the root of the checkout.
set -euo pipefail

node packages/cli/dist/cli-bundle.cjs config init winwindow
node packages/cli/dist/cli-bundle.cjs --config winwindow machine add closed-port --ip 127.0.0.1 --user probe --port 1
node .ci/scripts/quality/windows-orphan-window.mjs open
for ((i = 0; i < 100; i++)); do
    [ -e window-done.txt ] && break
    sleep 2
done
head -c 2000 chain.txt agent.txt person.txt
[ -e window-done.txt ] || {
    echo "the window did not answer"
    exit 1
}
jq -e '.end == "parent_gone" and (.ancestors | length) == 1' chain.txt >/dev/null || {
    echo "the opener is still there"
    exit 1
}
grep -qF "open a new terminal and set it there" agent.txt || {
    echo "the agent is not told what to do"
    exit 1
}
[ -s person.txt ] || {
    echo "the person got no answer"
    exit 1
}
if grep -qF "Direct machine access" person.txt; then
    echo "a person without an agent is refused"
    exit 1
fi
