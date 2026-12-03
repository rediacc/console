---
title: "Rediaccfile lifecycle"
description: "Health checks, repair classes, timeouts and shutdown order for Rediaccfile functions."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: en
---

# Rediaccfile lifecycle

Beyond `up()` and `down()`, a Rediaccfile can report the repository's health and repair it. Each function has a time limit, and `down()` always gets the chance to finish before containers stop. The basics are in [Services](/en/docs/services).

## Health

`health()` reports the repository's own state through its exit code: `0` ok, `1` warning, `2` error, `75` still warming (a warning). It runs on `rdc repo health`, `rdc machine health` and in the deploy health gate.

- Every Rediaccfile's `health()` runs and the worst level counts.
- A repository where no Rediaccfile defines `health()` reports no check, never healthy.
- A timeout is an error for `rdc repo health` and `rdc machine health`. The deploy health gate reads it as still warming and retries.

## Repair

`repair()` runs on `rdc repo repair`, and on `rdc machine repair` for a repository whose `health()` is not ok. It runs only when its own file's `health()` is not ok, and `health()` runs again afterwards. A failed or timed-out `repair()` is an error. A repository that is still warming should be left alone.

`repair()` receives `REDIACC_HEALTH_LEVEL` (`warning` or `error`) and `REDIACC_HEALTH_OUTPUT` (the tail of the `health()` output). A comment line declares how safe the function is:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Class | Who runs it |
|---|---|
| `auto-safe` | `rdc machine repair` and `rdc repo repair` run it on their own |
| `auto-with-backup` | Runs only with `--with-backup`, after a successful snapshot |
| `operator-only` | Never on its own. `rdc repo repair` asks first or takes `--yes`, and `rdc machine repair` never runs it |

A `repair()` with no declaration is `operator-only`. `window=only` limits the run to the machine's maintenance window (see [Monitoring](/en/docs/monitoring#repair)) unless `--window-override` is given. When several lines declare a class, the most restrictive counts.

## Timeouts

`up()` and `down()` get 10 minutes each. Change that with `--up-timeout` and `--down-timeout`, or with `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT` and `RENET_REPAIR_TIMEOUT` on the machine. A Rediaccfile can raise a limit with a comment line:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Key | Default | Cap |
|---|---|---|
| `up` | 10 minutes | 60 minutes |
| `down` | 10 minutes | 15 minutes |
| `backup` | 30 seconds | 300 seconds |
| `health` | 30 seconds | 300 seconds |
| `repair` | 5 minutes | 30 minutes |

A directive only raises a limit and is clamped to its cap, so a repository cannot shorten `down()` into a kill. Unknown keys are ignored with a warning. On a timeout the function is asked to stop, then killed 10 seconds later.

## Shutdown order

A repository's containers do not stop until its `down()` has finished. That covers `rdc repo down --unmount`, `machine converge`, a restart of the repository's Docker service and a host shutdown, and `down()` runs once per stop.

- When `down()` times out in a path that needs it first, such as `repo down --unmount`, the containers stay running. `--force` continues anyway.
- When `down()` times out during a host shutdown or a service restart, it is killed and the stop goes on.
- A crash of the Docker daemon or the host, or power loss, skips `down()`.

## Related

- [Services](/en/docs/services)
- [Autostart and recovery](/en/docs/autostart-recovery)
- [Monitoring](/en/docs/monitoring)
