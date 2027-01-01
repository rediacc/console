#!/bin/bash
# Tutorial 16: Live Migration
# Move a running repository, containers and database, from one machine to
# another with rdc repo migrate. The app starts fresh on the new machine from
# its disk: its in-memory counter begins at 1 again, and its database is there.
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
rdc machine prune "$M" --orphaned-repos --force --grace-days 0 --force-delete-mounted --yes 2>/dev/null || true
rdc machine prune "$M2" --orphaned-repos --force --grace-days 0 --force-delete-mounted --yes 2>/dev/null || true

# One delete, not two: the machine is derived from the ref, and a repo has a
# single home in the config. Leftovers on $M2 (the migrate target) are reaped by
# the `machine prune --orphaned-repos` sweep above, which matches by GUID.
rdc repo delete pulse --now --yes --archive-config -y 2>/dev/null || true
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

section "A live app, beating"
run_cmd "rdc term connect pulse --command 'docker logs heartbeat_app --tail 5'"

pause 2

section "Migrate it to another machine"
run_cmd "rdc repo migrate pulse --to $M2 --skip-dns --yes"

pause 2

section "It now runs on the new machine"
run_cmd "rdc repo list --machine $M2"

pause 2

section "The source: nothing runs here"
run_cmd "rdc repo list --machine $M"

pause 2

section "The app started on the new machine, from its disk"
run_cmd "rdc term connect pulse --command 'docker logs heartbeat_app --tail 5'"

pause 2

# End the on-camera portion; cleanup below is not recorded.
end_recording
# Cleanup. After the migrate the repo's home is $M2, so the ref derives $M2:
# that is what `down` and the second `delete` act on. $M keeps the old disk, and
# only the name with that machine ends it at once. It goes first, because the
# bare name is refused while an old disk is kept.
rdc repo down pulse --unmount 2>/dev/null || true
rdc repo delete "pulse@$M" --now --yes 2>/dev/null || true
rdc repo delete pulse --now --yes --archive-config -y 2>/dev/null || true
rdc machine prune "$M" --orphaned-repos --force --grace-days 0 --force-delete-mounted --yes 2>/dev/null || true
