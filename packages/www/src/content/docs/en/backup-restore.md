---
title: "Backup & Restore"
description: "Snapshot encrypted repositories to chunk storage, where only changed cells upload and every snapshot restores directly, or keep a copy on another machine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: en
proofs:
  - id: restore-new-name
    ref: packages/cli/src/commands/backup.ts#resolveRestoreTarget
    hash: '3895587b2893'
---

# Backup & Restore

Rediacc backs up encrypted repositories and restores them on the same machine or a different one. What leaves the machine is ciphertext, and the repository's disk key from the config is required to restore.

Two independent paths exist. A repository backed up one way is not backed up the other way.

| Path | Command | Use |
|------|---------|-----|
| Snapshots to chunk storage | `rdc backup snapshot` | History to go back through. The main path |
| A copy on another machine | `rdc repo push`, `rdc repo pull` | The current state on hardware under direct control. No cloud account |

## Take a snapshot

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

The first run uploads every written cell. Later runs upload only cells the store does not already hold, and every snapshot restores directly, with no chain of increments. Snapshots need an account server the machine can reach and a licensed repository; without them the command is refused, `--dry-run` included. See [Snapshots](/en/docs/backup-restore-snapshots).

## Restore
<!-- proof: restore-new-name -->

`rdc backup restore` turns a backup into a live repository. It is the same command for chunk storage and for a copy a push left on a machine.

**The first rule of recovery:** Never work on a customer's only copy. Make a copy first, and restore into a new place.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. List the whole snapshot ids with `rdc backup manifests my-app -o json`; the table shows a short form. The list also has the snapshots of its forks and of machines it was on before, each with its repository and machine.
2. Pick the point in time with `--at`, which takes a snapshot id or an RFC 3339 time. A time resolves to the newest snapshot of this repository from this machine at or before it, and a time with no earlier snapshot is refused. Before it reads anything, the restore says which repository, machine and time the snapshot is from. If the snapshot is of another repository, such as a fork, it asks first, and without a terminal it stops.
3. Name the result with `--as`. A restore under a new name overwrites nothing, and a name that already exists is refused.
4. Add `--up` to deploy the repository after the transfer.

Before placing anything, the restore test-opens the assembled image with the disk key from the config. A failure places nothing and keeps the download staged for a retry. `--allow-unopenable` places an image from before a change of the disk key.

Secrets stored in Rediacc do not come back with a restore: leave out `--up`, set them again with `rdc repo secret set <repo> --key <KEY> --value - --current ""`, then start the repository with `rdc repo up <repo>`. See [Repository secrets](/en/docs/repositories-secrets).

| Flag | Effect |
|------|--------|
| `--from <storeId>` | Read one named store, with no fallback. See [Backup Destinations](/en/docs/backup-destinations) |
| `--any-stream` | With `--at`, list the backups of forks and other machines too, and ask which one to use. Without a terminal the command stops with the list, and with a snapshot id the flag confirms that another repository is meant |
| `--path <file-or-dir>` | Restore only that path, with `--at` |
| `--to <dir>` | With `--path`, where to place it |
| `--no-seed` | Fetch every chunk from the store, which proves the store is readable |
| `--salvage` | Continue past lost chunks, with `--as`. See [Verify and repair](/en/docs/backup-restore-verify) |

[Config storage](/en/docs/config-storage) brings the disk key back on a fresh machine.

A backup opens only with the disk key of its repository, and the account never has it in readable form. The disk key is in the config of the workstation that made the repository.

- **With config storage.** Run `rdc auth login`, then `rdc vault enable`, add the new machine, and restore. An unlock key or the recovery code opens the storage.
- **Without it.** Copy the config file of the old workstation, or a backup of that file, into the config directory and name it with `--config <name>`. When no copy is left, nobody can open the backups. `rdc vault enable` prevents this, as long as it was run before the loss.

## Retention

The server prunes snapshots under a retention policy per repository lineage. Declare one with `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Rules, previews and delayed deletion are on [Retention and storage](/en/docs/backup-restore-retention).

## Hosted backup storage

The portal Storage page at `/account/backup-storage` shows hosted backup usage against the plan allowance and the repositories that use it. A machine on a Free license has no hosted backup. Over the allowance, existing backups are kept and new uploads are blocked until usage drops or the plan grows.

## In this section

- [Snapshots](/en/docs/backup-restore-snapshots): how they work, cost and limits.
- [Cold snapshots](/en/docs/backup-restore-cold): application-consistent runs.
- [Machine-to-machine copies](/en/docs/backup-restore-machine-copy): push, pull and migrate.
- [Retention and storage](/en/docs/backup-restore-retention): policy, delayed deletion, usage.
- [Verify and repair](/en/docs/backup-restore-verify): ladder, disk key check, salvage.
- [Critical-tier backups](/en/docs/backup-restore-critical): targets, hooks, cell size.
- [Scheduled backups](/en/docs/backup-restore-schedules): strategies and timers.

## Related

- [Backup Destinations](/en/docs/backup-destinations)
- [Backup Download](/en/docs/backup-download)
- [Pruning](/en/docs/pruning)
