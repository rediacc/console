#!/bin/bash
# Tutorial 16: Live Migration
# Move a running repository — containers, database, process memory — from
# one machine to another with rdc repo migrate --checkpoint. The app keeps
# an in-memory counter; after the migration the counter CONTINUES on the
# new machine instead of resetting to 1. That is process memory making
# the trip, not just disk.
#
# Prerequisites: shared tutorial config + TWO provisioned worker VMs
# (TUTORIAL_MACHINE_IP and TUTORIAL_BACKUP_HOST, as exported by run.sh).
# The CRIU-compatible demo app ships in .ci/tutorials/apps/heartbeat/.

set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib/tutorial-helpers.sh"

# Silence pre-recording setup so its output doesn't bleed into the cast.
exec 3>&1 4>&2
exec >"$TUTORIAL_SETUP_LOG" 2>&1

M="$TUTORIAL_MACHINE_NAME"
M2="${TUTORIAL_MACHINE2_NAME:-machine-12}"
M2_IP="${TUTORIAL_BACKUP_HOST:-192.168.111.12}"
M2_USER="${TUTORIAL_BACKUP_USER:-$TUTORIAL_MACHINE_USER}"
APP_DIR="$SCRIPT_DIR/apps/heartbeat"

# Pre-recording setup
rm -f ~/.config/rediacc/rediacc.json 2>/dev/null || true
rdc config init --ssh-key "$TUTORIAL_SSH_KEY"
rdc machine add "$M" --ip "$TUTORIAL_MACHINE_IP" --user "$TUTORIAL_MACHINE_USER"
rdc machine add "$M2" --ip "$M2_IP" --user "$M2_USER"
for ip in "$TUTORIAL_MACHINE_IP" "$M2_IP"; do
    for ((i = 1; i <= 30; i++)); do
        ssh -i "$TUTORIAL_SSH_KEY" -o StrictHostKeyChecking=no -o ConnectTimeout=2 \
            "$TUTORIAL_MACHINE_USER@$ip" true 2>/dev/null && break
        sleep 2
    done
done
rdc machine setup "$M" --yes
rdc machine setup "$M2" --yes
rdc machine prune "$M" --orphaned-repos --force --grace-days 0 --force-delete-mounted 2>/dev/null || true
rdc machine prune "$M2" --orphaned-repos --force --grace-days 0 --force-delete-mounted 2>/dev/null || true

# One delete, not two: the machine is derived from the ref, and a repo has a
# single home in the config. Leftovers on $M2 (the migrate target) are reaped by
# the `machine prune --orphaned-repos` sweep above, which matches by GUID.
rdc repo delete pulse --yes --archive-config -y 2>/dev/null || true
rdc repo create pulse --machine "$M" --size 2G
rdc repo sync upload pulse --local "$APP_DIR/"
rdc repo up pulse
# Wait until the heartbeat app is actually beating (postgres healthy +
# npm install done + first beats written) so the opening shot shows a
# live counter.
for ((i = 1; i <= 60; i++)); do
    rdc term connect pulse \
        -c 'docker logs heartbeat_app 2>&1 | grep -q "memory counter=3"' 2>/dev/null && break
    sleep 3
done

# Restore stdout/stderr so asciinema captures only the demo from here on.
exec >&3 2>&4

clear_screen

section "A live app — its in-memory counter is beating"
run_cmd "rdc term connect pulse --command 'docker logs heartbeat_app --tail 5'"

pause 2

section "Migrate it to another machine — live, memory included"
run_cmd "rdc repo migrate pulse --to $M2 --checkpoint --skip-dns"

pause 2

section "It now runs on the new machine"
run_cmd "rdc repo list --machine $M2"

pause 2

section "The source: stopped and unmounted — nothing runs here"
run_cmd "rdc repo list --machine $M"

pause 2

section "The counter CONTINUED — process memory made the trip"
run_cmd "rdc term connect pulse --command 'docker logs heartbeat_app --tail 5'"

pause 2

# End the on-camera portion; cleanup below is not recorded.
end_recording
# Cleanup. After the migrate the repo's home is $M2, so the ref derives $M2 —
# that is what `down`/`delete` act on. `--archive-config` also drops the config
# row, which makes any same-GUID residue left behind on the SOURCE machine
# orphaned, so the GUID sweep below can reap it.
rdc repo down pulse --unmount 2>/dev/null || true
rdc repo delete pulse --yes --archive-config -y 2>/dev/null || true
rdc machine prune "$M" --orphaned-repos --force --grace-days 0 --force-delete-mounted 2>/dev/null || true
