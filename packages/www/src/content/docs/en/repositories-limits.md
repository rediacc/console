---
title: "Repository resource limits"
description: "Cap a repository's memory, CPU, disk I/O and process count, and give it a RAM volume."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: en
---

# Repository resource limits

A repository has no memory, CPU or I/O limit by default, so one busy repository can take resources from the host and from every other repository on it. A limit caps the repository as a whole: its containers, its Rediaccfile `up()` and `down()`, and its RAM volume.

## Set limits

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Meaning |
|---|---|
| `--memory-max` | Memory cap (`10G`). At the cap, one of the repository's containers is OOM-killed and nothing outside the repository is |
| `--memory-high` | Throttle point below the cap, above which memory is reclaimed harder |
| `--cpu-max` | CPU cap in cores (`4`, `2.5`) or a percentage (`250%`) |
| `--io-max` | Disk cap: any subset of `rbps=`, `wbps=` (bytes per second), `riops=`, `wiops=` (operations per second) |
| `--pids-max` | Process cap |
| `--ram-volume` | Size of the RAM volume (see below) |
| `--clear-limits` | Remove every limit and the RAM volume |
| `--force` | Allow a memory cap below the repository's current use |

- The value `max` removes a single limit, for example `--memory-max max` or `--io-max wbps=max`.
- A change applies to the running repository without a restart.
- When the cap is reached, only the container holding the largest process is killed. The other containers and all other repositories keep running.
- `rdc machine status` shows memory use against the cap, OOM kills and the RAM volume, and names every repository without a memory cap.

## Who can change limits

The repository's containers, Rediaccfile and terminal sessions can neither read nor change its limits. An AI agent that changes the limits of a grand repository needs `REDIACC_ALLOW_GRAND_REPO`, as for a path grant. A fork needs nothing.

A fork inherits its parent's limits and RAM volume, so a fork of a capped repository never runs uncapped.

## RAM volume

`--ram-volume 8G` gives the repository a RAM disk at `.ram` inside its mount. Containers bind a path inside it like any repository path, for example `./.ram/data:/var/lib/data`.

Its pages count against the memory cap, so the cap must stay at least 1 GB above the volume size. `--memory-max 10G --ram-volume 8G` is accepted, and `--memory-max 8G --ram-volume 8G` is refused.

| Event | What is lost |
|---|---|
| `repo down --unmount`, planned reboot | Whatever `down()` does not save |
| Crash, power loss, unplanned reboot | Everything since the last `down()` |
| Backup or fork | The volume is not part of the image. A fork's `up()` restores from the parent's last save |

While the volume is mounted, `up()` and `down()` receive `REDIACC_RAM_DIR`. The pattern: in `up()`, restore saved data into `$REDIACC_RAM_DIR` only when `$REDIACC_RAM_DIR/.restored` is missing, then create that marker. In `down()`, stop the services, then copy the data out to a saved directory in the repository.

## Fork egress

`--egress <policy>` sets what a fork may reach on the network: `none`, `registry`, `open`, or a comma-separated host list. `--egress-shells bound|exempt` chooses whether terminal and VS Code shells follow that policy.

## Related

- [Repositories](/en/docs/repositories)
- [Storage and sizing](/en/docs/repositories-storage)
- [Services](/en/docs/services)
