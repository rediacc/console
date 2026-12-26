#!/usr/bin/env bash
# The bridge VM's swap file, run ON the bridge over `ssh bash -s` by _ensure_bridge_recording_tooling.
# The VM has 1 GiB and no swap while one rdc SEA process peaks above 300 MB, so a 2 GiB swap file
# absorbs the peak. Idempotent: no swap active creates the file only when it is absent (formatted under a
# temporary name, so a failed mkswap leaves nothing behind), records it in fstab once (so a reboot keeps it) and activates it; a swap already active changes nothing.
# SWAPFILE, FSTAB and SUDO are seams for the test; the defaults are the real paths.
set -euo pipefail

SWAPFILE="${SWAPFILE:-/swapfile}"
FSTAB="${FSTAB:-/etc/fstab}"
SUDO="${SUDO-sudo}"

if grep -q . < <(swapon --show --noheadings); then
    exit 0
fi
if [[ ! -f "$SWAPFILE" ]]; then
    # Built under a temporary name and moved into place once formatted, so a failure never leaves
    # an unformatted file at $SWAPFILE (a later run would see it, skip mkswap and fail at swapon).
    PENDING="$SWAPFILE.pending"
    $SUDO rm -f "$PENDING"
    if ! { $SUDO fallocate -l 2G "$PENDING" && $SUDO chmod 600 "$PENDING" && $SUDO mkswap -q "$PENDING"; }; then
        $SUDO rm -f "$PENDING"
        echo "bridge-swap: fallocate, chmod or mkswap failed for $SWAPFILE; the partial file was removed" >&2
        exit 1
    fi
    $SUDO mv "$PENDING" "$SWAPFILE"
fi
if ! grep -q "^$SWAPFILE " "$FSTAB" 2>/dev/null; then
    echo "$SWAPFILE none swap sw 0 0" | $SUDO tee -a "$FSTAB" >/dev/null
fi
$SUDO swapon "$SWAPFILE"
