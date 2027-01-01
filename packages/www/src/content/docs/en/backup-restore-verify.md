---
title: "Verify and Repair Backups"
description: "Check that snapshots restore, prove the disk key, repair damaged chunks, salvage what remains and read failure alerts."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: en
---

# Verify and Repair Backups

A snapshot that uploaded is not yet a snapshot that restores. Each snapshot carries a verification state, and the checks below move it.

| State | Set by | Proves |
|-------|--------|--------|
| `unverified` | Every new snapshot | Nothing yet |
| `verified` | The spot check after a run, `--deep`, or a clean `--store` pass | Anchor or stored chunks match their hashes |
| `proven` | `rdc backup check` or `--restore-test` | The disk key opens real content |
| `failed` | Any check that found a problem | Not to be relied on |

A `failed` snapshot stays failed until a check that read the same data passes. Retention also keeps the newest `verified` and newest `proven` snapshot of each stream, and deleting either is refused.

## Run a check

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` re-hashes every cell on the machine.
- `--store` has the server re-hash every stored chunk and name any missing or corrupt one. It covers the repository with its forks and its copies on other machines, because they share chunks.
- `--restore-test` restores the anchor's snapshot under a throwaway name from the store, compares it and deletes the copy. `--restore-to <machine>` runs it elsewhere when the source lacks free space.
- `rdc backup check` takes the newest snapshot of this repository from its machine, opens its listing with the disk key and restores one file to a scratch directory. Check a fork as `name:tag`. `--path <file>` picks the file. A snapshot without a stored listing is not `proven`.

The first three cannot be combined. Scheduled units hold no disk key, so `check` and `--restore-test` run from the CLI. A `check` every month and a `--restore-test` every quarter are a reasonable cadence.

## Scheduled verification

`rdc backup schedule` adds a spot check of random cells after each run and a daily timer that fully verifies one repository per run, rotating through all of them. A strategy's `verify` block tunes this.

## Prove the restore on each machine

A machine that never round-tripped is not backed up.

1. Run `rdc backup snapshot my-app`.
2. Confirm it with `rdc backup manifests my-app -o json`.
3. Run `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Compare the copy, then run `rdc repo delete my-app-drill --yes`.

The live repository is untouched. Keep any older backup arrangement running until this has passed.

## Repair and salvage

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` has the server re-read each damaged object, delete it only if still wrong, and re-upload the cell from the machine's anchor. It refuses while a backup holds the lineage, marks affected snapshots `failed`, and exits non-zero when the anchor lacks a chunk. `--dry-run` changes nothing.

`--salvage` is for snapshots that cannot be repaired. It restores only under a new name, writes bad cells as holes, lists them by byte range and exits non-zero with `restored-damaged`. A hole in the repository's encryption header makes the image unopenable, but a single file away from a bad cell still restores with `--path`.

## Listing keys

Snapshot listings are sealed to a public key that the CLI installs when the schedule deploys. `rdc backup toc-key sync my-app --dry-run` checks it, and `--replace` swaps a different one. A snapshot without a listing still restores whole.

## Failure alerts

A failed snapshot or verify, or a stream that stops reporting, reaches the account as one daily digest email per subscription, controlled by the backup health preference on the portal Notifications page. `rdc machine health` shows a failed verify and exits non-zero. Targets add their own alerts, see [Critical-tier backups](/en/docs/backup-restore-critical).

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Backup Snapshots](/en/docs/backup-restore-snapshots)
