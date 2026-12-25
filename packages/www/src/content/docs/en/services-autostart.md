---
title: "Autostart on boot"
description: "Mount repositories and start their services automatically when a machine boots."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: en
---

# Autostart on boot

Without autostart, repositories must be mounted and started by hand after a machine reboots. With autostart enabled, the machine mounts the repository, starts its Docker daemon and runs `up()` at boot. At shutdown it runs `down()`, stops the daemons and closes the encrypted volumes.

Enabling autostart stores a key file for the repository on the machine's disk. Anyone with root access to the machine can then mount the repository without the passphrase. Weigh that against the threat model first.

## Enable and disable

```bash
rdc repo admin autostart enable my-app    # asks for the repository passphrase
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

The passphrase keeps working while autostart is on. Disabling removes the stored key.

## After a transfer between machines

After `repo push`, `repo pull` or a migration, the key file on the new machine no longer matches. When autostart is enabled, `rdc repo up` detects that and regenerates the key file, printing `Refreshing keyfile credential for <guid>`. The passphrase is never changed. When autostart is off the check is skipped, and a failure does not block the deploy.

## Recovery after boot

A periodic reconciler recovers repositories that go down after boot. See [Autostart and recovery](/en/docs/autostart-recovery).

## Related

- [Services](/en/docs/services)
- [Autostart and recovery](/en/docs/autostart-recovery)
- [Repositories](/en/docs/repositories)
