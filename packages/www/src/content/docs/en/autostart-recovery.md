---
title: "Autostart & Recovery"
description: "How autostart brings repositories up at boot, how the periodic reconciler recovers repositories that go down later, and how to inspect recovery state."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: en
---

# Autostart & Recovery

Repositories with autostart enabled come up on their own at boot. If one goes down afterwards, a periodic reconciler brings it back, with no prompt and no manual restart. Enabling and disabling autostart is covered in [Services: Autostart on Boot](/en/docs/services-autostart).

## How autostart works

Enabling autostart adds a random keyfile as a second unlock method on the repository's encrypted volume, so the machine mounts it without the disk key. The disk key keeps working unchanged. At boot, the `rediacc-autostart.service` unit mounts each autostart repository, starts its Docker daemon and runs the Rediaccfile `up()` hook. On shutdown it runs `down()`, stops Docker and closes the volumes.

> **Security note:** the keyfile opens the repository without the disk key. Anyone with root on the machine can mount autostart repositories. Weigh that against the threat model before enabling autostart on sensitive repositories.

Repositories created before the fast keyfile unlock existed pay a multi-second key derivation per mount. Converting them is an operator task on the machine, with the repository unmounted.

## The periodic reconciler

Boot autostart runs once per boot, and the router watchdog restarts only containers inside a mounted repository with a running Docker daemon. The reconciler covers the rest. The `rediacc-autostart-reconcile.timer` unit fires about every 3 minutes and checks each autostart repository:

1. Is the volume mounted?
2. Is its Docker daemon running?
3. Are its services up?

When a check fails, the reconciler mounts the volume, starts the daemon and runs `up()`, using the keyfile. Healthy repositories, repositories owned by a running [cold backup](/en/docs/backup-restore-cold), and repositories in their back-off window are skipped.

| Layer | Handles |
|-------|---------|
| Router watchdog | A container that crashed inside a healthy repository |
| Reconciler | A repository whose volume or Docker daemon went away |

## Back-off and failure markers

A repository that fails to recover is retried with growing delays.

| Failure count | Wait before the next attempt |
|---------------|------------------------------|
| 1 | 1 minute |
| 2 | 2 minutes |
| 3 | 5 minutes |
| 4 | 15 minutes |
| 5 | 30 minutes |
| 6 and later | 60 minutes |

After 5 consecutive failures, the reconciler writes a marker file and logs an error. The marker survives log rotation and means the repository needs operator attention. Automatic recovery goes on, with one attempt every 60 minutes. A successful recovery removes the marker.

Common causes:

- An untrusted or expired repository license.
- A deleted keyfile, which leaves no way to mount without the disk key.
- A broken Rediaccfile, such as a syntax error or an `up()` that always fails.

## Inspect recovery

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Each marker file is named for a repository GUID. Match it to a name with `rdc repo list`. After the cause is fixed, the next attempt follows within 60 minutes. To try again at the next timer tick, delete the marker and the saved wait:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Related

- [Services: Autostart on Boot](/en/docs/services-autostart)
- [Backup & Restore](/en/docs/backup-restore)
