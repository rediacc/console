---
title: "Backup Snapshots"
description: "How chunk-storage snapshots work, what they cost against the quota, and what they do not promise."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: en
---

# Backup Snapshots

A snapshot is a complete, encrypted point-in-time copy of a repository. Data the backup store already holds is never uploaded twice. The properties below follow from that.

## Properties

- **Only changes cost anything.** The first run uploads all written data. Later runs upload only data that changed and that the store does not already hold.
- **Identical data is stored once.** Snapshots share their unchanged data, and so do a repository and its [forks](/en/docs/tutorial-forking).
- **Restores do not slow down with age.** Every snapshot restores directly, without replaying a chain of increments. Space that was never written stays empty, so a restore takes only the disk the data needs.
- **Every snapshot stands alone.** No full backup must be kept, and no broken increment invalidates later ones.
- **Verification checks every stored piece against its checksum.** See [Verify and repair](/en/docs/backup-restore-verify).
- **An interrupted run resumes.** Data that already landed is not sent again.

## Commands

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Option | Effect |
|--------|--------|
| `--dry-run` | Plan only. Still needs the license and an account server |
| `--cold` | Stop containers around the freeze. See [Cold snapshots](/en/docs/backup-restore-cold). Not combinable with `--dry-run` |
| `--reseed` | Distrust the local anchor and upload the full inventory. Re-charges quota |
| `--accept-identity-change` | Take the image as the new baseline after the repository's encryption identity changes or the repository shrinks. A scheduled run never carries it |
| `--bwlimit <rate>` | Upload cap, unlimited by default |
| `--read-bwlimit <rate>` | Cap on reading the image from disk (default `50M`, `0` = unlimited) |
| `--parallelism <n>` | Chunks uploaded at once (default 4) |
| `--hash-parallelism <n>` | Hashing workers (default 1, `0` = one per CPU, up to 16) |
| `--cpu-limit <percent>` | CPU ceiling, 1-100 (default 50) |

## Cost

Quota counts physical unique stored bytes after deduplication, so thirty snapshots of a slowly changing repository cost close to one. `rdc backup usage` shows stored bytes against the quota. Plan allowances are on the [pricing page](/en/pricing). A machine on a Free license has no hosted backup, and the backup commands refuse it with an upgrade message.

## What a snapshot does not promise

- **One repository at a time.** Two dependent repositories are not captured as a coordinated pair.
- **Not continuous replication.** Writes since the last snapshot can be lost.
- **Not certified WORM.** Cells are written create-only, a machine's grant cannot delete, and deletion happens server-side under retention. That blocks a compromised machine from destroying its backups, but it is not a compliance certification.

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Backup Destinations](/en/docs/backup-destinations)
- [Retention and storage](/en/docs/backup-restore-retention)
