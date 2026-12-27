#!/bin/bash
# Idempotently stage the branching demo state (app grand + app:work at v2 +
# stable branch at v1 + app:rollback checked out) on the tutorial machine.
# Used as the tutorial-branching storyboard setupCommand so the VS Code
# side-by-side scene has both forks live at render time.
#
# Env: TUTORIAL_MACHINE_NAME (default machine-11)

set -euo pipefail
export REDIACC_SKIP_FILE_WRITE_GUARD=1
# Licensing is enforced: repo create/fork need a subscription token (tutorial-licence.sh).
# shellcheck source=tutorial-licence.sh
TUTORIAL_LICENCE_QUIET=1 source "$(dirname "${BASH_SOURCE[0]}")/tutorial-licence.sh"
M="${TUTORIAL_MACHINE_NAME:-machine-11}"

# Pre-start the in-sandbox openvscode server for a repo so the browser scene's
# own `vscode connect --url-only` reuses a warm server (cold start costs ~10s+
# of recorded footage). The tunnel process is killed once the URL prints; the
# server itself keeps running until the storyboard teardown stops it.
prewarm_vscode() {
    local repo="$1" out pid i
    out="$(mktemp)"
    rdc vscode connect "$repo" --browser --url-only >"$out" 2>/dev/null &
    pid=$!
    for ((i = 1; i <= 120; i++)); do
        grep -q '^http' "$out" 2>/dev/null && break
        kill -0 "$pid" 2>/dev/null || break
        sleep 1
    done
    # Signal the CHILD first, then the subshell — same pattern as
    # run_cmd_interrupt. When rdc is a TUTORIAL_RDC_CMD wrapper function, $pid
    # is the function-subshell: killing only it orphans the real process,
    # which keeps holding the tunnel.
    pkill -INT -P "$pid" 2>/dev/null || true
    kill -INT "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
    rm -f "$out"
}

list="$(rdc repo list --machine "$M" 2>/dev/null || true)"

if grep -q "rollback" <<<"$list" && grep -q "work" <<<"$list"; then
    rdc repo up app:work >/dev/null 2>&1 || true
    rdc repo up app:rollback >/dev/null 2>&1 || true
    prewarm_vscode app:rollback
    prewarm_vscode app:work
    exit 0
fi

# Reaching here means the staged chain is absent or PARTIAL (interrupted
# run, re-provisioned machine, stale config rows). Tear down whatever
# half-exists on the machine and in the config, then rebuild from scratch.
#
# `repo delete --archive-config` is the config-row reaper: it drops the entry
# from resources.repositories (into deletedRepositories) so `repo create` below
# is not refused by a stale row. Machine-side delete is idempotent, so a ref
# whose image is already gone still archives cleanly.
for r in app:rollback app:work app; do
    rdc repo delete "$r" --now --archive-config -y >/dev/null 2>&1 || true
done
rdc repo delete app:latest --now --archive-config -y >/dev/null 2>&1 || true
rdc repo create app --machine "$M" --size 2G
rdc repo admin template apply app --template app-postgres

# Rebind the staged stack to its allocated loopback IPs on conflict-free
# ports (5433/3100) so it coexists with whatever else runs on the machine
# (my-app's template binds wildcard 5432/3000). The patch is applied to the
# GRAND right after template apply — `repo create` leaves it mounted, so
# term connect works — and every fork inherits the fixed files, so forks can
# `--up` directly. ${DB_IP}/${SERVICE_IP} resolve per-repo at compose time.
PATCH_B64="$(
    base64 -w0 <<'PATCH'
set -e
sed -i \
    -e 's/listen_addresses=\*/listen_addresses=${DB_IP} -c port=5433/' \
    -e 's#@${DB_IP}:5432/#@${DB_IP}:5433/#' \
    -e 's/-h localhost/-h ${DB_IP} -p 5433/' \
    -e 's/rediacc.service_port=3000/rediacc.service_port=3100/' \
    docker-compose.yml
sed -i \
    -e 's/const PORT = 3000;/const PORT = 3100;/' \
    -e "s/const HOST = '0.0.0.0';/const HOST = process.env.SERVICE_IP || '0.0.0.0';/" \
    app/server.mjs
sync && sync
PATCH
)"
rdc term connect app -c "echo $PATCH_B64 | base64 -d | bash"
rdc repo fork app --tag work --up
rdc repo up app:work

# `sync` after each write: repo commit reflink-clones the LUKS image at the
# btrfs level, and a just-written file can still sit in the inner ext4 page
# cache — the clone would then miss it (commit's own syncfs only covers the
# outer filesystem). Double sync settles ext4 -> loop -> btrfs propagation.
rdc term connect app:work -c 'echo v1 > version.txt && sync && sync'
rdc repo commit app:work --message 'v1 baseline'
# The v1 commit's GUID, the base of the diff below. `repo log` walks from the
# tip, so right after the commit its first entry is the commit just made.
V1_COMMIT="$(rdc repo log app:work -o json | jq -r '.entries[0].guid')"
rdc repo branch app:work --branch stable
rdc term connect app:work -c 'echo v2 > version.txt && sync && sync'
rdc repo commit app:work --message 'v2 risky change'
rdc repo diff app:work --base "$V1_COMMIT"
rdc repo checkout stable --from app:work --tag rollback
rdc repo up app:rollback
prewarm_vscode app:rollback
prewarm_vscode app:work
