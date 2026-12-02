#!/usr/bin/env bash
# The bridge VM's swap file, run ON the bridge over `ssh bash -s` by _ensure_bridge_recording_tooling.
# The VM has 1 GiB and no swap while one rdc SEA process peaks above 300 MB, so a 2 GiB swap file
# absorbs the peak. Idempotent: no swap active creates the file only when it is absent, records it in
# fstab once (so a reboot keeps it) and activates it; a swap already active changes nothing.
# SWAPFILE, FSTAB and SUDO are seams for the test; the defaults are the real paths.
set -euo pipefail

SWAPFILE="${SWAPFILE:-/swapfile}"
FSTAB="${FSTAB:-/etc/fstab}"
SUDO="${SUDO-sudo}"

if swapon --show --noheadings | grep -q .; then
    exit 0
fi
if [[ ! -f "$SWAPFILE" ]]; then
    $SUDO fallocate -l 2G "$SWAPFILE"
    $SUDO chmod 600 "$SWAPFILE"
    $SUDO mkswap -q "$SWAPFILE"
fi
if ! grep -q "^$SWAPFILE " "$FSTAB" 2>/dev/null; then
    echo "$SWAPFILE none swap sw 0 0" | $SUDO tee -a "$FSTAB" >/dev/null
fi
$SUDO swapon "$SWAPFILE"
