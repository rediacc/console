---
title: "Critical-Tier Backups"
description: "Declare a protection target for a repository that must lose minutes rather than a day, quiesce the application with a hook, and tune the cell size."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: en
---

# Critical-Tier Backups

A repository that must lose minutes rather than a day declares a protection target. Snapshots then run on a short cadence, only changed cells upload, and the account watches the target.

## Declare a target

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Measure how much the repository changes with `rdc backup churn`. The result gives a projection and a cell-size recommendation.
2. Declare the target for one repository with `--repo-rpo <repo>=<duration>`, or for every repository the strategy covers with `--rpo <duration>` (at least `5m`, `none` clears it).
3. Read the monthly cost estimate the command prints. A repository without a measurement is refused until `churn` has run, or `--no-estimate` is passed. `--dry-run` shows the change without writing it.

The target is a loss window: the time between the last change a restore can bring back and a failure, upload time included. A run that finishes later than the target is a miss even when the snapshot succeeds. `rdc machine health` shows the achieved figure beside the target.

An unchanged repository records an `unchanged` run instead of a new snapshot. Every run has a deadline, so a hung run is killed and counts as a miss. Repositories of one machine share a single run slot.

## Missed-target alerts

A stream with a target sends its own alert when its next run is overdue or its last three runs missed, at most once per stream per 6 hours. The alert names the target, the achieved figure and the reason. Detection runs hourly, so an alert can lag a miss by up to an hour. A stream without a target stays on the daily digest.

## Pre-backup hook

A repository can quiesce its application around the freeze with two optional Rediaccfile functions.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

On a hot run, `backup_prepare` runs, the filesystem is frozen, and `backup_finish` always runs afterwards, even after a failed prepare. Upload starts only after `backup_finish` returns, so the application is never held during the upload. Each function times out after 30 seconds by default (300 at most) and is killed past that. A snapshot that used the hook is recorded as `app-quiesced`, and one without as `crash-consistent`. A cold run never uses the hook.

The hook is repository code and runs without the backup credentials. A hook that fails or times out is recorded and reported, and a finish that timed out alerts at once because the application may still be quiesced.

## Cell size

The default cell is 4 MiB. A repository of small scattered writes, such as a mail store, uploads far fewer bytes at 1 MiB, while large clustered writes gain nothing from a smaller cell. `rdc backup churn` recommends a size, and `--repo-cell-size mail=1M` applies it on `strategy set`.

Changing the cell size re-seeds the repository: every cell uploads again, is charged as live until retention drops the old chain, and forks on the old grid stop deduplicating. A scheduled run never changes the grid by itself. A size that would cut the image into more than 262,144 cells is refused.

## Related

- [Retention and storage](/en/docs/backup-restore-retention)
- [Scheduled backups](/en/docs/backup-restore-schedules)
- [Verify and repair](/en/docs/backup-restore-verify)
