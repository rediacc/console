---
title: "Monitoring"
description: "Check machine health, repository health, containers, services and storage, and run diagnostics from the CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: en
---

# Monitoring

The CLI reports the health of a machine, its repositories, containers and services, and the local environment. Every check is read-only and returns an exit code, so the same commands work by hand and in CI.

## Machine health

```bash
rdc machine health server-1
```

The report covers system resources, containers, systemd services, disk health, repository mounts and usage, backups, licences, outdated Rediacc agent processes, repository health and proxy certificates. Each finding has a code, a severity (`info`, `warning`, `error` or `critical`), a subject and a detail. Findings with a safe fix also carry a `fix`.

| Exit code | Meaning |
|---|---|
| `0` | No finding |
| `1` | Warning |
| `2` | Error |
| `3` | Critical: a failing disk, or a container or service in a restart loop |

Add `--output json` for the full report, including `findings` and one `repo_health` entry per repository.

Certificates under 21 days from expiry raise `cert.expiry.near` (a warning, an error under 7 days). The proxy renews 30 days ahead, so an alert means renewal has been failing for days. `acme.challenge.cname-shared` flags DNS records that make renewals collide. Both are fixed by [repair](/en/docs/monitoring-repair).

## Repository health

A Rediaccfile can define a `health()` function: exit `0` is ok, `1` a warning and `2` an error ([Services](/en/docs/services)).

```bash
rdc repo health my-app@server-1
```

A repository without a `health()` check prints **no check** and exits `0`; it is never reported as healthy. A check that times out, is killed or cannot reach the machine is an error. `rdc machine health` runs every mounted repository's check and folds the worst level into its own exit code.

## Containers, services and repositories

`rdc machine status` takes one flag per view. Each view accepts `--output json`.

| Command | Shows |
|---|---|
| `rdc machine status server-1` | Host, memory, disk, datastore and per-repository overview |
| `rdc machine status server-1 --containers` | Container state, health, CPU, memory and owning repository |
| `rdc machine status server-1 --services` | systemd units, state and restart counts |
| `rdc machine status server-1 --repositories` | Size, mount state, Docker daemon, containers and disk usage |

`--health-check` adds active container checks. `--stability-check` flags failed units and units with more than 3 restarts. `--search <text>` filters repositories by name or mount path.

## Storage health

`rdc machine status server-1 --storage-health` reports quota, allocation, unique and shared data, and reclaimable space per repository, plus a pool summary. See [Storage health and scrub](/en/docs/monitoring-storage).

## Repair

`rdc machine repair` applies the safe fixes for health findings and re-checks. Classes, maintenance windows, repository repair and the ACME anchor are in [Repair](/en/docs/monitoring-repair).

## Diagnostics

```bash
rdc doctor
```

`rdc doctor` checks the CLI, Node.js, the Rediacc agent, Docker, the active config, the SSH key and local virtual machine support. Each check reports OK, Warning or Error, and the exit code is `0`, `1` or `2` accordingly. Run it first when anything fails.

## Service readiness during deploys

During `repo up`, services that Docker reports healthy are trusted at once. Other HTTP services are probed over TCP for up to 15 seconds. A [Docker health check](https://docs.docker.com/reference/dockerfile/#healthcheck) on slow-starting services gives deploys a clear ready signal.

## Related

- [Monitoring: repair](/en/docs/monitoring-repair)
- [Monitoring: storage health and scrub](/en/docs/monitoring-storage)
- [Troubleshooting](/en/docs/troubleshooting)
- [Services](/en/docs/services)
- [SIEM integration](/en/docs/siem-integration)
