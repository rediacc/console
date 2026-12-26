---
title: "Live Migration Rules"
description: "What rdc does with --checkpoint and --skip-checkpoint in this version, and what the option needed until now."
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
    hash: 'b3595f4a1e48'
  - id: checkpoint-restore
    ref: agent:checkpoint_commands.go#runCheckpointRestore
    hash: '05b1b5279996'
---

# Live Migration Rules

> `--checkpoint` is not accepted in this version. The app starts from its disk. This page describes what may come back in a later version.

| Command | Effect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Refused in this version. The app starts from its disk. |
| `rdc repo up <repo> --skip-checkpoint` | No effect in this version: the app always starts from its disk. |

## In a later version

The option may come back in a later version. This is what it needed until now.

Checkpoint and restore (CRIU) saves the memory state of running containers so they continue where they stopped, on the same machine or on another. It is opt-in per container, and applications must tolerate the connection resets that a restore causes.

### Opt in with a label

<!-- proof: checkpoint-create -->

Add `rediacc.checkpoint=true` to each container whose process state should be kept. Containers without the label, such as databases and caches, start fresh and recover through their own mechanisms (a write-ahead log or an append-only file). CRIU is installed by `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Do not set CRIU capabilities by hand. `renet compose` adds the minimum a labelled container needs: a small set of extra capabilities, no AppArmor confinement, and the host user namespace. Containers without the label keep the stricter default posture. Docker's default seccomp profile stays in place.

### Checkpoint flows

<!-- proof: checkpoint-restore -->

`repo up` restores checkpoint data automatically when it exists. The memory image is put back only when nothing has run on the disk since it was taken. Otherwise the app starts from its disk, and rdc says so. Restore follows compose `depends_on`: databases start and become healthy first, then labelled application containers are restored.

Restored processes that hold the parent's addresses reach the fork's own services instead, so they use the fork's data and never the parent's.

### Write applications that survive a restore

- **TCP connections are stale after a restore.** No supported flow preserves established connections, so every persistent connection (database pools, websockets, queues) must handle `ECONNRESET` and reconnect.
- Use connection-pool libraries that reconnect automatically.
- Add a safety net for stale-socket errors raised by library internals, such as an `uncaughtException` handler in Node.js.
- Leave restart policies alone. They are managed automatically.
- Connect to other services by service name, not by Docker DNS names.

The [heartbeat template](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) is a reference implementation.

### Checkpoint and restore limits

<!-- proof: checkpoint-create -->

Checkpoints have these constraints:

- **Kernel.** Linux 6.1 or later on both machines.
- **Host networking.** Containers on custom network configurations cannot be checkpointed.
- **Memory.** The checkpoint is as large as the resident memory of the process. A process caching 4 GB produces a 4 GB checkpoint.
- **Same-machine live fork.** `rdc repo fork <name> --tag <tag> --checkpoint` followed by `rdc repo up` works while the parent runs. Restored processes are redirected from the parent's addresses to the fork's own, and the first reuse of a restored TCP connection still fails.

## Related

- [Rules of Rediacc](/en/docs/rules-of-rediacc)
- [Backup & Restore](/en/docs/backup-restore)
- [Repositories](/en/docs/repositories)
- [Live migration tutorial](/en/docs/tutorial-live-migration)
