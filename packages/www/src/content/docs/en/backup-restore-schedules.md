---
title: "Scheduled Backups"
description: "Define named backup strategies, bind them to machines, deploy them as schedules on the machine and run, inspect or cancel backups."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: en
proofs:
  - id: fork-rule
    ref: packages/cli/src/services/backup/backup-schedule-targets.ts#isKnownFork
    hash: 9bb5a352dc50
  - id: name-grammar
    ref: packages/cli/src/services/backup/backup-schedule-targets.ts#tagsOf
    hash: 4a303a45c244
---

# Scheduled Backups

A strategy is a named schedule with a backup mode, an optional bandwidth limit, repository filters and a retention policy. Strategies are bound to machines, and a deploy turns the bound ones into scheduled timers on the machine.

A common setup is an hourly hot strategy for every original repository plus a weekly cold one for repositories that need [application-consistent snapshots](/en/docs/backup-restore-cold). Shared cells are stored once.

## Define a strategy

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Option | Effect |
|--------|--------|
| `--destination <name>` | A label for the destination. Add `--target <storeId>` to pick a store, see [Backup Destinations](/en/docs/backup-destinations) |
| `--cron <expression>` | Schedule, such as `"0 2 * * *"` |
| `--mode <hot\|cold>` | Backup mode |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Upload, disk-read and CPU caps. `none` clears the last two |
| `--include <repos>`, `--exclude <repos>` | Comma-separated filters. Setting one clears the other, and `none` clears a filter |
| `--include-forks`, `--no-include-forks` | Also back up the forks of every repository the strategy covers. Off by default |
| `--retention <spec>` | For example `last=7,daily=7,weekly=4,monthly=6`. `none` removes it. See [Declare a policy](/en/docs/backup-restore-retention#declare-a-policy) for the apps it reaches |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | See [Critical-tier backups](/en/docs/backup-restore-critical) |
| `--enable`, `--disable` | Turn the strategy on or off |

Unknown names are refused when the strategy is saved.

List and inspect with `rdc backup strategy list` and `rdc backup strategy show <name>`. Remove with `rdc backup strategy remove <name>`, add `--unbind` to drop it from every machine, or `--destination <name>` to remove one destination only.

## Originals and forks

<!-- proof: fork-rule, name-grammar -->

A strategy backs up originals. A fork is a copy to work on, so its backup is optional. Without `--include`, a strategy covers everything on the datastore except the forks recorded in the config. A repository the config does not know stays covered.

| To back up | Use |
|------------|-----|
| One original | `--include orders` |
| One fork | `--include orders:test` |
| An original and its forks | `--include 'orders:*'` |
| All forks | `--include-forks` |

`--include` limits a strategy to the names it lists. To add one fork to a strategy that covers everything, give the fork a target with `--repo-rpo orders:test=24h`, or a second strategy. `--exclude orders` leaves out the original, and `--exclude 'orders:*'` its forks too.

Creating, deleting or promoting a fork with rdc on a computer updates the deployed schedule. It stays as it is after a command that ran through the hosted service, while a backup is running, and when the timers name no account server. rdc then says so, and `rdc backup schedule -m server-1` updates it. After a promote the original keeps its backups, now with the promoted data.

When the original is deleted or a fork is renamed in the config, the fork can become an original that the timers still leave out. `rdc backup status` names such an app and exits with 1.

A schedule deployed with rdc 4.0.1 also backs up forks. Run `rdc backup schedule -m server-1` once after the update, from the config that deployed it. The run first prints the originals that stay and the forks that are left out, and `--dry-run` prints the same without a change. Forks that were backed up until then are named in a warning, with their ids, because another config can have one of them as an original. Snapshots already stored are not deleted.

Update rdc on every computer that shares the config before using `--include-forks`: rdc 4.0.1 drops that setting when it saves the config.

## Bind and deploy

A strategy bound to no machine is never deployed. Binding changes only the local config, so the machine is untouched until a deploy.

1. Bind: `rdc backup strategy bind hourly-hot --machine server-1`. Undo with `unbind`.
2. Preview: `rdc backup schedule -m server-1 --dry-run`. It lists each strategy as `created`, `updated`, `unchanged` or `removed`.
3. Deploy: `rdc backup schedule -m server-1`. Re-run after every strategy or binding change. After the last strategy was disabled or unbound, it removes the timers from the machine. Until then they run on. It asks first, because this stops every scheduled backup there, and timers of another config can look the same. A script confirms it with `--adopt-origin`.

The deploy only touches schedules whose content changed, so a repeat does nothing. If a backup is running for a strategy about to change, the deploy stops with a hint to cancel it or pass `--force`, which applies the change on the next tick without killing the run. `--reset-failed` clears the machine's record of earlier failed runs after a successful deploy, and is off by default so earlier failures stay visible to alerting.

The deploy compares the new timers with those on the machine. It names every original that would be backed up less often, with the longest gap or the number of backups a week, before and after. Several backups within an hour count as one. A person is told and the deploy goes on, and an AI agent is refused. A time that was set on the machine itself, with `systemctl edit`, stays in force and is not compared.

## Run, inspect and cancel

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` starts a backup now, even when no timers are deployed. `status` shows timers, recent results and one row per destination, and names every repository whose own backup has stopped. A fork that no schedule covers is listed as optional and is no finding. Omit the strategy name to act on all of them.

## Keep large repositories out of frequent strategies

A large, fully regenerable repository, or one whose backup would outlast the interval, belongs in a weekly strategy through `--include`, since an overrun drops every timer fire during it ([Cold snapshots](/en/docs/backup-restore-cold)). Backing up only the raw sources is often enough.

## Pool space and interruptions

Every run works from a momentary datastore snapshot, so the data is consistent while repositories keep writing. Until the run ends, that snapshot pins shared blocks, so deletions and [trims](/en/docs/repositories-storage#reclaim-space-with-trim) free less space. The [storage health report](/en/docs/monitoring#storage-health) shows how much is pinned. A stop or reboot aborts the transfer, and the next run continues from the cells already stored.

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Backup Destinations](/en/docs/backup-destinations)
- [Retention and storage](/en/docs/backup-restore-retention)
