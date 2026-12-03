---
title: "Monitoring: Storage Health and Scrub"
description: "Read the storage health report for quota, shared and reclaimable space, and check the weekly BTRFS scrub."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: en
---

# Monitoring: storage health and scrub

Repositories are sparse BTRFS images, and forks share blocks with their parent. The storage health report shows what each repository really costs the pool, and the weekly scrub detects silent corruption.

## Storage health report

```bash
rdc machine status server-1 --storage-health
```

| Column | Meaning |
|---|---|
| Quota | Maximum size the repository can grow to |
| Allocated | What the image occupies in the pool now |
| Unique | Data owned only by this repository |
| Shared | Blocks reused with other repositories through reflinks |
| Reclaimable | Allocated space no longer used; [`rdc repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim) returns it. `-` when unmounted |
| Discards | Whether the encrypted volume passes discards through |
| Divergence | Share of the image unique to this repository |
| Frag | Extents per GB; informational |

Quota and allocation differ on purpose. A repository with a 20 GB quota that stores 6 GB costs the pool about 6 GB, so total quota can exceed the pool size.

Below the table, a pool summary shows the fill level and how much space backup snapshots pin. While a backup runs, its snapshot keeps referencing shared blocks, so deletions and trims free less space until the cycle ends. Stale snapshots from interrupted backups are removed automatically, or with `rdc machine prune`. A second summary gives virtual size, unique data, shared data and efficiency. Efficiency near 100% is normal for many forks of one parent.

The scan takes 5 to 15 seconds.

### About fragmentation

The Frag column counts extents of the copy-on-write image, so it reads high under database and container workloads and does not predict read speed on SSDs. There is deliberately no defragment command: defragmenting unshares forks and snapshots and can inflate pool usage. See [the benchmark](/en/blog/i-benchmarked-btrfs-fragmentation).

## Weekly scrub

Every machine runs a BTRFS scrub weekly, on Sunday at 02:00 machine time with a random delay of up to an hour, at idle I/O priority. Expect about 8 minutes per 100 GB on SSD. The timer is installed automatically after a renet upgrade.

The last result appears as `scrub_status` in `rdc machine status server-1 --system --output json`.

| Status | Meaning |
|---|---|
| `ok` | Last scrub found no errors |
| `never_run` | The timer was just installed |
| `overdue` | Last scrub was over 14 days ago |
| `errors_found` | Checksum mismatches; see `total_errors` and `uncorrectable` |
| `failed` | The scrub exited with an error |

Uncorrectable blocks cannot be repaired, because single-disk BTRFS holds no second copy. Restore the affected repository from the latest backup ([Backup and restore](/en/docs/backup-restore)).

### Run a scrub now

After a power failure or disk migration:

```bash
rdc term connect server-1 -c "sudo renet maintenance scrub --datastore /mnt/rediacc"
```

## Related

- [Monitoring](/en/docs/monitoring)
- [Repositories](/en/docs/repositories)
- [Limits](/en/docs/limits)
