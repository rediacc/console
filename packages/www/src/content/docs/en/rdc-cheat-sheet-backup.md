---
title: Backup Cheat Sheet
description: "Quick reference for rdc backup, restore, retention, schedule and migration commands."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: en
---

# Backup Cheat Sheet

Commands for snapshots, restores, retention, schedules and moving repositories between machines. Snapshots go to the chunk store, which needs an account server and a licensed repository. Run any command with `--help` for every option. The general commands are on the [RDC CLI Cheat Sheet](/en/docs/rdc-cheat-sheet).

## Snapshots and restore

| Command | Description |
|---------|-------------|
| `rdc backup snapshot <repo>` | Upload a snapshot: full inventory first, changed data after |
| `rdc backup snapshot <repo> --dry-run` | Report what would be uploaded |
| `rdc backup manifests <repo> -o json` | List stored snapshots with their repository and machine |
| `rdc backup browse <repo>` | List the files a repository contains |
| `rdc backup verify <repo>` | Verify the backup against the chunk store |
| `rdc backup usage` | Stored bytes against the quota |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Restore a snapshot under a new name and start it |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Delete one snapshot; the next garbage collection frees its data |

## Retention

| Command | Description |
|---------|-------------|
| `rdc backup retention <repo>` | Show the policy enforced for a repository lineage |
| `rdc backup retention preview <repo>` | Show what the next sweep would delete |
| `rdc backup retention set <repo> --keep-daily 7` | Declare a policy; `--stream <id>` limits it to one stream |
| `rdc backup retention clear <repo>` | Remove the policy, so every snapshot is kept |

## Strategies and schedules

A strategy binds a destination, a schedule and a mode. `backup schedule` deploys bound strategies to a machine as timers.

| Command | Description |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Create or update a strategy |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Inspect or delete strategies |
| `rdc backup schedule -m <machine>` | Deploy strategies; `--dry-run` previews the timers |
| `rdc backup run [<name>] -m <machine>` | Run strategies now |
| `rdc backup status [<name>] -m <machine>` | Timer state, recent results and repositories whose backup has stopped |
| `rdc backup cancel [<name>] -m <machine>` | Cancel running backups |

## Move repositories between machines

| Command | Description |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Copy to another machine as a backup artifact |
| `rdc repo pull <repo>@<machine> --from <machine>` | Pull from another machine; `--up` starts it |
| `rdc repo migrate <repo> --to <machine>` | Move a repository and update DNS |
| `--checkpoint` | On push: keep process memory state. Migrate does not take it for now |
| `--provision <provider>` | Create the destination at a cloud provider |
| `--bwlimit <limit>` | Limit transfer bandwidth, such as `10M` |
| `--skip-dns` | On migrate: leave DNS unchanged |

A pushed copy is a backup artifact. Boot it with `rdc backup restore`.

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Backup Destinations](/en/docs/backup-destinations)
- [RDC CLI Cheat Sheet](/en/docs/rdc-cheat-sheet)
