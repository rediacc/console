---
title: "Monitoring: Storage Health and Scrub"
description: "Read the storage health report for quota, shared and reclaimable space, and check the weekly datastore integrity scrub."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: en
---

# Monitoring: storage health and scrub

A repository takes disk only for the data it holds, and forks share unchanged data with their parent. The storage health report shows what each repository really costs the pool, and the weekly scrub detects silent corruption.

## Storage health report

```bash
rdc machine status server-1 --storage-health
```

| Column | Meaning |
|---|---|
| Quota | Maximum size the repository can grow to |
| Allocated | What the repository occupies in the pool now |
| Unique | Data owned only by this repository |
| Shared | Data shared with forks and other related repositories |
| Reclaimable | Allocated space no longer used; [`rdc repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim) returns it. `-` when unmounted |
| Discards | Whether space freed inside the repository returns to the pool |
| Divergence | Share of the repository unique to it |
| Frag | Fragmentation score; informational |

Quota and allocation differ on purpose. A repository with a 20 GB quota that stores 6 GB costs the pool about 6 GB, so total quota can exceed the pool size.

Below the table, a pool summary shows the fill level and how much space backup snapshots pin. While a backup runs, its snapshot keeps referencing shared data, so deletions and trims free less space until the cycle ends. Stale snapshots from interrupted backups are removed automatically, or with `rdc machine prune`. A second summary gives virtual size, unique data, shared data and efficiency. Efficiency near 100% is normal for many forks of one parent.

The scan takes 5 to 15 seconds.

### About fragmentation

The Frag column reads high under database and container workloads and does not predict read speed on SSDs. There is deliberately no defragment command: defragmenting would stop forks and snapshots from sharing data and can inflate pool usage.

## Weekly scrub

Every machine runs an integrity scrub of its datastore weekly, on Sunday at 02:00 machine time with a random delay of up to an hour, at idle I/O priority. Expect about 8 minutes per 100 GB on SSD. The schedule is set up automatically when the Rediacc agent is installed or updated.

The last result appears as `scrub_status` in `rdc machine status server-1 --system --output json`.

| Status | Meaning |
|---|---|
| `ok` | Last scrub found no errors |
| `never_run` | The scrub is scheduled but has not run yet |
| `overdue` | Last scrub was over 14 days ago |
| `errors_found` | Checksum mismatches; see `total_errors` and `uncorrectable` |
| `failed` | The scrub exited with an error |

Uncorrectable blocks cannot be repaired, because a single-disk datastore holds no second copy. Restore the affected repository from the latest backup ([Backup and restore](/en/docs/backup-restore)).

### Run a scrub now

After a power failure or disk migration:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

The command ends when the scrub is done and prints no result. Read the result in `scrub_status`.

## Related

- [Monitoring](/en/docs/monitoring)
- [Repositories](/en/docs/repositories)
- [Limits](/en/docs/limits)
