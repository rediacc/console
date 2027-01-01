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
proofs:
  - id: after-delete
    ref: packages/cli/src/commands/repo-delete-backups-left.ts#sayWhatStays
    hash: c1d4c4e906f1
  - id: kept-newest
    ref: private/account/src/services/backup-gc.service.ts#BACKUP_ORPHAN_KEEP_LAST
    hash: 2bc724d75215
  - id: kept-margin
    ref: private/account/src/services/backup-gc.service.ts#BACKUP_KEPT_DISK_MARGIN_DAYS
    hash: ede054a54da1
  - id: purge-by-id
    ref: packages/cli/src/commands/backup-purge.ts#deletedApp
    hash: 5c5d7bdddd93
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

1. Read the policy in force and where it comes from with `rdc backup retention my-app`. Without a name, the command lists only the policies that were set, with an app and its forks in one line.
2. Run `preview` to see what the next sweep would delete and the space it frees. Nothing is deleted.
3. Run `set` with at least one rule. `set` replaces every rule, so pass the whole policy each time, and `set` without rules is refused.
4. Run `clear` to return to the default. The default applies then, and it deletes older backups too. With a delayed-deletion window the change can take effect later.

| Rule | Keeps |
|------|-------|
| `--keep-last <n>` | The most recent snapshots |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | The newest snapshot of each of that many periods |
| `--keep-within <duration>` | Every snapshot within that span of the stream's newest one, such as `24h` |
| `--stream <id>` | Applies the policy to one stream |

A strategy can carry the policy for its repositories: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, and `--retention none` removes it. It goes to the apps that the strategy itself covers. A strategy that covers only a fork sets no policy, because a fork shares the history of its app. For the same reason, a policy on an app also removes old backups of its forks.

When two strategies with different policies cover the same app, neither is sent, and `rdc backup schedule` names both. Give them the same `--retention`, leave the app out of one, or set a policy for the app itself with `retention set`. A policy that is already in force stays until then, and `rdc backup retention clear my-app` returns to the default.

The newest snapshots that passed a check are also protected, see [Verify and repair](/en/docs/backup-restore-verify).

A single snapshot goes with `rdc backup snapshots delete my-app <snapshot-id>`. Data that only it used is removed 7 days after the [delay for deletions](#delayed-destruction). A snapshot of a fork is refused under the name of its app, so name the fork, as `my-app:test`. When the repository of a snapshot is not in the config any more, a person deletes it at a terminal and types its id.

## After a repository is deleted

<!-- proof: after-delete, kept-newest, kept-margin -->

| Deleted | Its cloud backups |
|---------|-------------------|
| An app, by a person who approves it with a passkey | They stay as they are until 7 days after the machine lets the disk go, or until the [delay for deletions](#delayed-destruction) ends if that is later. Then the newest 3 of each stream are kept for 90 days, and then they expire |
| An app, by a script or an AI, or without that approval | They stay, and count against the plan quota, until a person deletes them |
| An app, with `rdc repo delete my-app --now --purge-backups` | All of them are deleted when the delay ends, those of its forks too. Only a person can do this. In a script, the app is deleted, its backups stay, and the command ends with an error that names the command for them |
| A fork | They stay, and count against the plan quota, until a person deletes them or the retention policy of the app removes them |

The machine keeps the disk of an app for at least 7 days, or not at all with `--now`.

The snapshots of a deleted fork are stored with those of its app. A person deletes them one by one, as above. `rdc backup purge my-app` deletes all of them together, with every backup of the app, when the delay for deletions ends.

### The app is already deleted

<!-- proof: purge-by-id -->

After a delete with `--now`, `rdc backup purge my-app` still works. After any other delete the name of the app is not in the config any more, so its backups are deleted by its id:

```bash
rdc backup purge --lineage <id>
```

1. Take the command with the id from the output of the delete, or run `rdc backup purge my-app`, which names it. `rdc backup usage` lists the ids too.
2. Type the id once more when the command asks.
3. To take it back before the delay ends, run the same command with `--cancel`.

When forks of the app are still in the config, their backups go along, and only a person at a terminal can do it. Without its backups, an app can still be brought back with `rdc repo undelete` while its machine keeps the disk.

## Delayed destruction

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

With a window of `D` days (0 to 30, 7 by default), a snapshot delete, a repository purge (`rdc backup purge`) and a retention change that keeps less all wait `D` days, and can be undone until then with `undelete` or `purge --cancel`. A deleted snapshot keeps restoring while it waits, and the owner and admins are notified at once. A change that keeps more applies immediately. A purge deletes the data when the window ends. After a snapshot delete or a change that keeps less, the data is removed `D + 7` days after the request.

Limits: the account server enforces the window, not the object store, so this is not WORM storage. It does not protect against an owner or admin who waits it out, or against the loss of the storage itself when there is a single destination.

## Live and waiting storage

`rdc backup usage` reports two figures. Live is what kept snapshots can restore, and only it counts against the plan quota. Waiting is storage no kept snapshot names any more, held for a 7-day grace before deletion and not charged.

Waiting storage is capped at twice the plan quota. Above the cap, a stream that committed under 60 minutes ago is refused a new upload until it drains, and the run misses its [protection target](/en/docs/backup-restore-critical). A stream running hourly or slower is never refused. `rdc backup reconcile --check` compares the stored-bytes ledger with the store and exits 1 on a difference.

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Pruning](/en/docs/pruning)
- [Backup Destinations](/en/docs/backup-destinations)
