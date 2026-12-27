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

The log continues when a container is removed and a new one is created. Cap its size with `logrotate`:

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

Per-user data-roots accumulate on long-running hosts. Preview, then remove, those whose daemon is gone and that are older than the threshold (30 days by default). The images in them go too:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

To run it daily, schedule the second command with the host's scheduler, such as cron. `--max-age` takes hours, days or weeks, such as `12h`, `30d` or `2w`, but not `0`.

## Stop a user's environment

The [dashboard](#dashboard) has a **Stop** button on each environment. Users stop their own. An administrator sees every environment and can stop each one. Stopping ends the running processes. The workspace and the home folder stay, except in [ephemeral mode](/en/docs/hub-configuration#ephemeral-mode).

To name administrators, set `HUB_ADMIN_USERS` in `hub/.env` to their usernames, separated by commas, and restart the Hub on the machine:

```bash
sudo systemctl restart rediacc-hub
```

The restart does not stop the environments, and users stay signed in.

Root can also work on the Hub's machine, without a sign-in. When the Hub listens on another port than 7112, add `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Removing a user at the provider takes effect at the next sign-in. `signout` ends the access now and closes open terminals, but the environment keeps running until `stop` or the idle timeout. Sign a user out before the stop, because the next request of a signed-in user starts the environment again.

`HUB_ADMIN_USERS`, the three commands and `--max-age` in days or weeks need a Rediacc agent newer than 4.0.1. `rdc machine setup <machine>` updates it.

## Related

- [Hub](/en/docs/hub)
- [Hub configuration](/en/docs/hub-configuration)
- [Hub OAuth](/en/docs/hub-oauth)
- [Backup & Restore](/en/docs/backup-restore)
