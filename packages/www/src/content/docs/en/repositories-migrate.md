---
title: "Migrate a repository"
description: "Move a repository to another machine with a short stop, and clean up leftovers after failed operations."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: en
---

# Migrate a repository

`rdc repo migrate` moves a repository from one machine to another. The first copy is made while the app runs. Then the app stops, the changes since then follow, and it starts on the new machine. The stop is that last copy plus the start of the app, usually seconds to a few minutes, depending on how fast data is being written.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## How a migration runs

1. **Pre-copy.** Data is transferred while the repository keeps running on the source.
2. **Cutover.** The repository stops on the source, a final pass syncs the remaining changes, and the repository starts on the target.
3. **Switch.** Routing points at the new machine and DNS is updated, unless `--skip-dns` is given.

By default the source images are deleted once the move succeeds. Pass `--keep-source` to keep them.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Options

| Option | Description |
|---|---|
| `--to <place>` | Destination machine or cluster |
| `--provision <provider>` | Provision the target through a cloud provider first, for example `hetzner` or `linode` |
| `--checkpoint` | Not accepted for now. The app starts fresh from its disk on the target |
| `--bwlimit <limit>` | Transfer cap, for example `12.5M`, `12Mi` or `100Mbps` |
| `--skip-dns` | Leave DNS records unchanged |
| `--keep-source` | Keep the source images after a successful move |
| `--delta-base <guid>`, `--strategy <strategy>` | Advanced control of the cutover delta. See [delta transfer](/en/docs/repo-branching-delta) |

## Push or migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operation | Copy | Move |
| Source afterwards | Unchanged | Removed unless `--keep-source` |
| Downtime | None | Brief cutover |
| DNS update | No | Yes, unless `--skip-dns` |
| Typical use | Backup, staging clone | Machine replacement |

## Clean up leftovers

After deleting repositories or recovering from failed operations, orphaned mount directories and lock files can remain. Preview, then remove them:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Only resources with no matching repository image are removed, and non-empty mount directories are never removed. See [Pruning](/en/docs/pruning) for the full set of options.

## Related

- [Repositories](/en/docs/repositories)
- [Live migration tutorial](/en/docs/tutorial-live-migration)
- [Migration guide](/en/docs/migration)
