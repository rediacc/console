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
proofs:
  - id: old-disk-kept
    ref: packages/cli/src/commands/repo-migrate-source.ts#saySourceKept
    hash: 6f3babb047c1
  - id: two-disks
    ref: packages/cli/src/services/repo/two-disks.ts#olderDiskNext
    hash: e4ceed0196d6
  - id: move-broke-off
    ref: packages/cli/src/commands/repo-migrate-said.ts#moveFailed
    hash: 7d86f6a6ca91
  - id: move-given-up
    ref: packages/cli/src/commands/repo-migrate-abandon.ts#giveUpMove
    hash: 2deb5294ca64
---

# Migrate a repository

`rdc repo migrate` moves a repository from one machine to another. The first copy is made while the app runs. Then the app stops, the changes since then follow, and it starts on the new machine. The stop is the shutdown of the app, that last copy, and the start on the new machine, usually seconds to a few minutes.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## How a migration runs

1. **Pre-copy.** Data is transferred while the repository keeps running on the source.
2. **Cutover.** The repository stops on the source, a final pass syncs the remaining changes, and the repository starts on the target.
3. **Switch.** Routing points at the new machine and DNS is updated, unless `--skip-dns` is given.

An app moves together with its forks. All of them are copied first, while they run. Then each one stops, moves and starts by itself, the app first. When the disk is encrypted and the config has no password for it, the password is asked for before anything is copied.

Both machines need a version of Rediacc that knows this move. When one has an older version, nothing is copied, and the command names the machine to update: `rdc machine setup <machine>`.

## The old disk

<!-- proof: old-disk-kept, two-disks -->

The old machine keeps the disk of each app for at least 7 days after its start on the new machine. The disk stays longer when the old machine is switched off in between, because only the hours that it runs count. Nothing starts from it. `rdc repo deleted list` shows it with its end. With `--keep-source` it stays until a person deletes it, at a terminal: `rdc repo delete my-app@server-1 --now`.

To move the app back with everything that was written since, use the same command the other way round. That is possible at once. While the old disk is there, only the differences travel:

```bash
rdc repo migrate my-app --to server-1
```

The old disk is only read for that. It keeps its own end, so the old machine then has two disks of the app: the one in use, and the older one. `rdc repo deleted list` names both. A person at a terminal deletes the older one with `rdc repo delete my-app@server-1 --old-disk`. Until then the app cannot be deleted or moved away again.

To take the old disk as it is, without what was written since, delete the app on the new machine first, so that two copies never take new data at the same time, and then bring back the old disk:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

An app that has forks is named with its tag in the delete, here `my-app:latest@server-2`.

## When a move breaks off

<!-- proof: move-broke-off, move-given-up -->

The command says where the app and each fork is: on the old machine, on the new one, or stopped in between with its data complete. Next to each stands the command that goes on. In most cases it is the same `rdc repo migrate` again, which asks both machines and continues where the move stopped. `rdc repo status my-app` names a move that is still open as well, with both ways on: the command that finishes it and the one that gives it up.

To give up a move while the app is still on the old machine, name the same target with `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

The app stays where it is, and the copy that waits on the target is deleted. The command also says which of the app and its forks run. A move that breaks off leaves one that was down before it down. Right after a break the machine may still be starting the app again: the command then asks for a repeat in a few minutes. A move that is further is refused, with the command that finishes it. `--abandon` also works for an app that was deleted on its old machine in the meantime. Only a person can give up such a move, and only while the old machine proves that it still has the whole disk.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Options

| Option | Description |
|---|---|
| `--to <place>` | Destination machine or cluster |
| `--provision <provider>` | Provision the target through a cloud provider first, for example `hetzner` or `linode` |
| `--checkpoint` | Not accepted in this version. The app starts from its disk |
| `--bwlimit <limit>` | Transfer cap, for example `12.5M`, `12Mi` or `100Mbps` |
| `--skip-dns` | Leave DNS records unchanged |
| `--keep-source` | Keep the old disk until a person deletes it. Without this option it goes after at least 7 days |
| `--abandon` | Give up a move that broke off, while the app is still on the old machine |
| `--delta-base <guid>`, `--strategy <strategy>` | Advanced control of the cutover delta. See [delta transfer](/en/docs/repo-branching-delta) |

## Push or migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operation | Copy | Move |
| Source afterwards | Unchanged | Stopped, its disk kept for at least 7 days, or with `--keep-source` until a person deletes it |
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
