---
title: "Backup Destinations"
description: "Send each backup strategy to more than one store, restore from the store that holds the best snapshot, and read one status row per destination."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: en
---

# Backup Destinations

A backup strategy can write to more than one store. Each destination is a separate recovery point with its own snapshot and status row, so a failing store never spoils another. All stores belong to one account.

## Stores

Every subscription has a store named `home`, which a destination that names no store writes to. Two more kinds can be registered.

- `hosted-r2`: a second hosted region. Registration takes an id and the region.
- `customer-s3`: a bucket on S3, RustFS or any S3-compatible service. Registration takes an id, the HTTPS endpoint, the bucket, the signing region (default `us-east-1`) and one access key pair.

A machine never holds a customer bucket's keys, only short-lived URLs for one store.

Registration is an account API call, not an `rdc` command: `POST /backups/stores` registers, `GET /backups/stores` lists and `DELETE /backups/stores/<id>` retires. Changes need an API token with the `backup:manage` scope, created by a current organization owner or admin, and listing needs `backup:read`. Each change is audited, and no listing shows a secret.

The server checks a store before accepting it. Stores that do not enforce checksums are refused, an endpoint must use HTTPS on port 443 and must not be in an internal network, and a store that refuses a delete is registered with clean-up disabled. Registering an existing id rotates its credentials. A store cannot be retired while an enabled destination names it, and `home` cannot be retired.

The plan limits the store count, `home` included: 1 with the free license, 2 on the Free plan, 3 on Professional, 5 on Business and 10 on Enterprise.

## Name a destination's store

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` needs `--destination` and defaults to `home`. Two enabled destinations of one strategy cannot name the same store, and an unregistered store is refused with the list of registered ids.

Each scheduled run takes one snapshot per enabled destination, in declaration order. A failed destination does not skip the next, and the run still exits non-zero. `--replicate-from <storeId>` makes a destination a replica that the account server fills from another store, so the machine uploads nothing to it.

## Restore from a store

`backup restore`, `backup browse --at` and `backup download --store` accept `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Without `--from`, the account server ranks the stores holding the lineage, the one whose newest snapshot passed its last verify first. The command starts there and moves on when the failure belongs to the store: a server error, a refused grant or an unresponsive endpoint. A missing, expired or corrupt snapshot looks the same everywhere, so that error is shown instead. With `--from`, only that store is read. If the ranking cannot be read, `home` is used.

## Status per destination

`rdc backup status` prints one row per destination: the store, its last run and result, its newest snapshot, the last verify result and whether clean-up is enabled. The newest snapshot is that of any repository on the machine, so two more columns name single repositories: `stopped` lists those whose own backup is overdue, and `noBackup` those with no backup of their own. A stopped backup ends the command with exit code 1. A missing one does not, because a schedule may leave a repository out on purpose. A store the account cannot report on shows `-`, and the missed-run check runs per store.

## Quota and clean-up

Hosted stores count toward the plan quota by physical unique stored bytes, shown by `rdc backup usage`. A customer bucket's bytes are not counted, but the metadata kept for it is metered like a hosted store's.

A store with clean-up disabled keeps every object. Expired snapshots stop being offered for restore, and the bucket grows until the same id is registered again with keys that may delete.

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Retention and storage](/en/docs/backup-restore-retention)
- [Scheduled backups](/en/docs/backup-restore-schedules)
