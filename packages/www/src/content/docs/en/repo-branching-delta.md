---
title: "Delta push and pull"
description: "Transfer only the changed blocks of a repository between machines, using an immutable base present on both ends."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: en
---

# Delta push and pull

When the same immutable base exists on two machines, `rdc repo push` and `rdc repo pull` move only the changed blocks instead of the whole encrypted image. A 1 GB repository with a few changed blocks transfers in megabytes.

## Automatic delta

No flag is needed in the normal case. After a full push, the CLI keeps the pushed image as an immutable base on both machines and records it. The next push of that repository ships only the delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

A full re-push of an existing fork needs `--force`, because that replaces the whole image.

## Pin a base

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` names an immutable commit that exists on both machines. It must be identical on both ends, which a commit or an `--immutable` fork guarantees.
- `--strategy <auto|physical|shared>` controls how changed blocks are detected. `auto` is right in nearly all cases.
- `pull --force` overwrites an existing local repository.

## Limits

- Delta transfer works between machines only. A push to cloud object storage always sends the full image.
- The base must be present and byte-identical on both machines.

See the [delta transfer tutorial](/en/docs/tutorial-delta-transfer) for a worked run.

## Related

- [Git-like branching](/en/docs/repo-branching)
- [Migrate a repository](/en/docs/repositories-migrate)
