---
title: Backup Limits and Quota
description: Concurrency, retention and storage quota limits for Rediacc backups.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: en
---

# Backup Limits and Quota

Backups are limited by concurrency rules, by retention policy and by a storage quota per subscription.

## Limits

| Limit | Value |
|---|---|
| Snapshots per repository | No limit beyond the storage quota. Every snapshot restores independently |
| Simultaneous snapshots of one repository | 1. A second run is skipped, not queued. Run it again afterwards |
| Simultaneous cold snapshots | 1 per datastore. A second `rdc backup snapshot --cold` is refused immediately and stops nothing |
| Backup frequency | No minimum interval. Cap upload speed with `rdc backup strategy set <name> --bwlimit "6M"` |
| Cross-machine backup | Supported. The destination needs enough datastore space |

## Retention

Declare retention with `rdc backup retention set` and the flags `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` or `--keep-within`. Retention is enforced server-side. Preview a policy with `rdc backup retention preview`. `rdc backup retention clear` removes the policy, and the default of the plan or server applies again. Each plan has its own ceiling for these values.

## Storage quota

Snapshots go to hosted chunk storage, metered per subscription in **physical unique stored bytes**: what is held after deduplication. Snapshots that share data, and repositories in one fork family, count that data once. The quota per plan is on the [pricing page](/en/pricing). A subscription can carry its own override, so check the real figure:

```bash
rdc backup usage
```

Registered (free) accounts have no hosted storage and back up to their own S3 store.

The quota is checked before data moves. A snapshot that would exceed it is refused when the machine asks to upload. Landing exactly on the quota is allowed, and one byte over is refused. Uploads still in flight count as used. Going over quota never deletes anything: new uploads stop and existing snapshots stay.

## When a subscription lapses

Backup storage becomes read-only. Existing snapshots stay readable, and no new ones upload. When a paid plan ends and the account moves to the Free plan, the data is kept for at least **30 days** and then deleted. When a subscription expires without that move, the data is kept for **60 days**. A suspension by itself deletes nothing. A refund on the subscription pauses the deletion.

Machine-to-machine copies made with `rdc repo push` do not use this quota. They land in the destination datastore and are bounded by its free space.

## Related

- [Backup Destinations](/en/docs/backup-destinations)
- [Backup Restore](/en/docs/backup-restore)
- [Limits & Quotas](/en/docs/limits)
