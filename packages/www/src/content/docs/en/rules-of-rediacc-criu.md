---
title: "Live Migration Rules"
description: "Label containers for checkpoint and restore, and write applications that survive a restore."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: en
---

# Live Migration Rules

> `--checkpoint` is not accepted in this version. The app starts from its disk. This page describes what may come back in a later version.

Checkpoint and restore (CRIU) saves the memory state of running containers so they continue where they stopped, on the same machine or on another. It is opt-in per container, and applications must tolerate the connection resets that a restore causes.

## Opt in with a label

Add `rediacc.checkpoint=true` to each container whose process state should be kept. Containers without the label, such as databases and caches, start fresh and recover through their own mechanisms (a write-ahead log or an append-only file). CRIU is installed by `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Do not set CRIU capabilities by hand. `renet compose` adds the minimum a labelled container needs: a small set of extra capabilities, no AppArmor confinement, and the host user namespace. Containers without the label keep the stricter default posture. Docker's default seccomp profile stays in place.

## Checkpoint flows

| Command | Effect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Saves process state before stopping. The next `repo up` restores it. This is the main same-machine flow. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Captures memory and disk state of labelled containers and transfers the volume. Restore on the target. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Clones the running parent's state into a fork. The fork's `repo up` restores it while the parent keeps running. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Refused for now. Without the option the app moves with its disk and starts fresh on the new machine. |
| `rdc repo up <repo> --skip-checkpoint` | Ignores saved state and starts fresh. |

`repo up` restores checkpoint data automatically when it exists. The memory image is put back only when nothing has run on the disk since it was taken. Otherwise the app starts from its disk, and rdc says so. Restore follows compose `depends_on`: databases start and become healthy first, then labelled application containers are restored.

Restored processes that hold the parent's addresses reach the fork's own services instead, so they use the fork's data and never the parent's.

## Write applications that survive a restore

- **TCP connections are stale after a restore.** No supported flow preserves established connections, so every persistent connection (database pools, websockets, queues) must handle `ECONNRESET` and reconnect.
- Use connection-pool libraries that reconnect automatically.
- Add a safety net for stale-socket errors raised by library internals, such as an `uncaughtException` handler in Node.js.
- Leave restart policies alone. They are managed automatically.
- Connect to other services by service name, not by Docker DNS names.

The [heartbeat template](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) is a reference implementation.

## Related

- [Rules of Rediacc](/en/docs/rules-of-rediacc)
- [Backup & Restore](/en/docs/backup-restore)
- [Repositories](/en/docs/repositories)
- [Live migration tutorial](/en/docs/tutorial-live-migration)
