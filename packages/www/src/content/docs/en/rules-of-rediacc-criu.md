---
title: "Live Migration Rules"
description: "The memory of containers is not saved in this version: what --checkpoint does, and what that means for an app."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: en
proofs:
  - id: checkpoint-create
    ref: agent:checkpoint_commands.go#runCheckpointCreate
    hash: 'a29234ae57e9'
  - id: checkpoint-restore
    ref: agent:checkpoint_commands.go#runCheckpointRestore
    hash: 'f1a0755f3d42'
---

# Live Migration Rules

> The memory of running containers is neither saved nor put back in this version. Every app starts from its disk.

| Command | Effect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo up <repo> --skip-checkpoint` | No effect in this version: the app always starts from its disk. |
| `renet hub start --checkpoint` and the label `rediacc.hub.checkpoint` | No effect in this version: an idle container is removed, and its workspace stays. |
| The label `rediacc.checkpoint=true` | No effect in this version: it saves nothing and gives the container no extra rights. The start of the app says so. |

## What this means for an app

<!-- proof: checkpoint-create -->

- **Memory ends with a stop.** What a container holds only in memory is gone after a stop, a move or a start on another machine, and a fork does not get it. Keep in a volume whatever must survive.
- **Connections end too.** Every lasting connection (database pools, websockets, queues) must connect again by itself. Use libraries that do so.
- **A copy of a running app** holds what is on the disk at that moment, as after a power cut. For a copy that holds everything, stop the app first.
- **Rights.** A service that needs a capability such as `NET_ADMIN` for itself names it in its compose file with `cap_add`. [Capability labels](/en/docs/services-privileges#capability-labels) says which ones are accepted.
- **Restart policies** are managed automatically. Leave them alone.
- **Addresses.** Connect to other services by service name, not by Docker DNS names.

## Memory that an earlier version saved

<!-- proof: checkpoint-restore -->

An app can still hold memory that an earlier version saved. The next start does not use it: it lays it aside in the volume, and the app starts from its disk. The start names the command that deletes it.

## Related

- [Rules of Rediacc](/en/docs/rules-of-rediacc)
- [Backup & Restore](/en/docs/backup-restore)
- [Repositories](/en/docs/repositories)
- [Live migration tutorial](/en/docs/tutorial-live-migration)
