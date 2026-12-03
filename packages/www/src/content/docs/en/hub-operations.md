---
title: "Hub Operations"
description: "Monitor Hub environments with the dashboard and audit log, and clean up abandoned per-user data."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: en
---

# Hub Operations

This page covers day-two tasks for a running Hub: the dashboard, the audit log and cleanup of abandoned user data. For installation, see [Hub](/en/docs/hub).

## Dashboard

Each user has a dashboard at `/_hub/dashboard` on the Hub domain. It shows running environments with their status and template, one-click links to each route, idle timers, and disk usage, container and image counts per user. Statistics refresh about every 30 seconds.

## Audit log

Every user-initiated container or image event on a per-user daemon (create, start, stop, destroy, kill, pull, push) is appended as one JSON line to `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

The log continues across checkpoint and restore. Cap its size with `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Clean up abandoned data

Per-user data-roots accumulate on long-running hosts. Preview, then remove, those whose daemon is gone and that are older than the threshold (30 days by default):

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

To run it daily, schedule the command with a systemd timer (`OnCalendar=daily`, `Persistent=true`) whose service runs the second command.

## Stop a user's environment

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Related

- [Hub](/en/docs/hub)
- [Hub configuration](/en/docs/hub-configuration)
- [Hub OAuth](/en/docs/hub-oauth)
- [Backup & Restore](/en/docs/backup-restore)
