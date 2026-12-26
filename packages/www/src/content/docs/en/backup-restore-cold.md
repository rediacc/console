---
title: "Cold Snapshots"
description: "Stop a repository around the freeze so the stored image is application-consistent, and what a cold run refuses."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: en
---

# Cold Snapshots

A hot snapshot is crash-consistent: the state after a power cut, with no downtime. Most databases and queues recover from it. A cold snapshot stops the repository's containers before the freeze, so the application opens the image without recovering first. Cold trades a short outage for that guarantee.

```bash
rdc backup snapshot my-app --cold
```

## What a cold run does

For each selected repository:

1. Stop its containers through the Rediaccfile `down()` hook.
2. Flush the repository to disk.
3. Confirm the containers stopped.
4. Take an instant point-in-time copy of the repository.
5. Start the containers again.

The upload begins only after every repository is back up. The outage is the stop and start, and it does not grow with repository size, because the copy takes the same moment whatever the size. A repository with no running containers is snapshotted with no outage.

Typical stop and start per repository: 5-15 s for a small one, 20-45 s for a web app with cache, 60-120 s for a database with queues and mail. Repositories restart concurrently, so the run's wall-clock time depends on the host.

## What a cold run refuses

A cold run is never silently downgraded to hot.

- **Containers that did not stop.** The repository is refused. Failing to confirm counts as not stopped.
- **An unreadable license.** Such a repository is skipped without being stopped. If none is readable, the run is refused before anything stops.
- **A second cold run on the same datastore.** A busy lock refuses it outright.

If a run is interrupted while containers are down, they are started again before it exits, and machine recovery restarts them if the run is gone.

## Check the result

If `up()` fails after the snapshot, containers are restarted directly and a watchdog keeps retrying until they run, whatever their restart policy.

1. Run `rdc machine status <machine> --containers` and compare with the expected set.
2. Read the run's final log line, `Cold backup: post-snapshot restart summary`. A non-empty `failed_repos` names repositories to inspect.

## Overlapping schedules

A run that outlasts its schedule interval does not queue another. Timer fires during the run are dropped, with no alarm and no catch-up, and `Persistent=true` does not replay them. Check `systemctl show <unit> -p ActiveEnterTimestamp` for a service that has been activating longer than expected. To run every cycle, use `OnUnitInactiveSec` instead of `OnCalendar`, which starts each run after the previous one ends and lets the time of day drift.

## Choosing hot or cold

| | Hot | Cold |
|---|-----|------|
| Consistency | Crash-consistent | Application-consistent |
| Downtime | None | Per-repository stop and start |
| Frequency | Hourly or faster | Daily or weekly |

Both write to the same chunk store, and data that both contain is stored once. A repository can be on an hourly hot strategy and a weekly cold one. Strategies are on [Scheduled backups](/en/docs/backup-restore-schedules).

## Related

- [Backup Snapshots](/en/docs/backup-restore-snapshots)
- [Autostart & Recovery](/en/docs/autostart-recovery)
