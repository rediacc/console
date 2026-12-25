---
title: "Backup Retention and Storage"
description: "Declare how much snapshot history to keep, delay destructive requests, and read live and waiting storage."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: en
---

# Backup Retention and Storage

The server enforces retention over the chunk store, so no client-side prune is needed. A policy belongs to a repository lineage: a repository and its forks share one history, and a policy set on the name covers the family. Each backup stream (one repository on one machine) is also protected on its own, so retention never removes a stream's newest snapshots or its current anchor, and a fork pruning its history cannot consume another stream's floor.

With no policy declared, a server or plan default applies.

## Declare a policy

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Read the policy in force and where it comes from with `rdc backup retention my-app`.
2. Run `preview` to see what the next sweep would delete and the space it frees. Nothing is deleted.
3. Run `set` with at least one rule. `set` replaces every rule, so pass the whole policy each time, and `set` without rules is refused.
4. Run `clear` to return to the default. It never means keep nothing, and never keep everything.

| Rule | Keeps |
|------|-------|
| `--keep-last <n>` | The most recent snapshots |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | The newest snapshot of each of that many periods |
| `--keep-within <duration>` | Every snapshot within that span of the stream's newest one, such as `24h` |
| `--stream <id>` | Applies the policy to one stream |

A strategy can carry the policy for its repositories: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, and `--retention none` removes it. Snapshots passing their checks are also protected, see [Verify and repair](/en/docs/backup-restore-verify).

A single snapshot goes with `rdc backup snapshots delete my-app <snapshot-id>`, and data only it used is freed by the next garbage collection. A snapshot of a fork is refused under the name of its app, so name the fork, as `my-app:test`. When the repository of a snapshot is not in the config any more, a person deletes it at a terminal and types its id. The same goes for `rdc backup purge --lineage <id>` when only forks of the app are left.

## Delayed destruction

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

With a window of `D` days (0 to 30), a snapshot delete, a repository purge (`rdc backup purge`) and a retention change that keeps less all wait `D` days, and can be undone until then with `undelete` or `purge --cancel`. A deleted snapshot keeps restoring while it waits, and the owner and admins are notified at once. A change that keeps more applies immediately. The bytes are removed `D + 7` days after the request.

Limits: the account server enforces the window, not the object store, so this is not WORM storage. It does not protect against an owner or admin who waits it out, or against the loss of the storage itself when there is a single destination.

## Live and waiting storage

`rdc backup usage` reports two figures. Live is what kept snapshots can restore, and only it counts against the plan quota. Waiting is storage no kept snapshot names any more, held for a 7-day grace before deletion and not charged.

Waiting storage is capped at twice the plan quota. Above the cap, a stream that committed under 60 minutes ago is refused a new upload until it drains, and the run counts as a missed target. A stream running hourly or slower is never refused. `rdc backup reconcile --check` compares the stored-bytes ledger with the store and exits 1 on a difference.

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Pruning](/en/docs/pruning)
- [Backup Destinations](/en/docs/backup-destinations)
