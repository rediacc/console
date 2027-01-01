---
title: Services
description: >-
  Deploy and manage containerized services with a Rediaccfile: start, stop,
  bulk operations and the compose rules every service follows.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: en
---

# Services

Services are the containers a repository runs. A **Rediaccfile**, a Bash script inside the repository, defines how they start and stop, and `renet compose`, the command of the Rediacc agent on the machine, runs them on the repository's own Docker daemon.

## The Rediaccfile

A Rediaccfile is named `Rediaccfile` or `rediaccfile` and sits at the root of the repository or in a first-level subdirectory. Hidden directories are skipped. The file is sourced, so its functions share one shell and see the exported environment.

| Function | Runs when | On failure |
|---|---|---|
| `up()` | The repository starts | A failure at the root stops everything. A failure in a subdirectory is logged and the rest continue |
| `down()` | The repository stops | Best effort: every Rediaccfile is attempted |
| `health()` | A health check runs | Exit `0` ok, `1` warning, `2` error, `75` still warming |
| `repair()` | `rdc repo repair` | Fixes what its own `health()` reported |

Every function is optional. A minimal file:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Use `renet compose --` rather than `docker compose`: it applies host networking, assigns IPs and adds the labels the proxy needs, and plain `docker compose` is rejected. Do not use `sudo docker`: `sudo` drops `DOCKER_HOST`, and Rediacc blocks it.

### Order and layout

`up` runs the root first, then subdirectories A to Z. `down` runs subdirectories Z to A, then the root. Independent service groups each get a subdirectory with its own Rediaccfile and compose file.

### Environment

| Variable | Description |
|---|---|
| `REDIACC_WORKING_DIR` | Mount path of the repository |
| `REDIACC_REPOSITORY` | Repository GUID |
| `REDIACC_NETWORK_ID` | Identifier of the repository's isolated environment |
| `DOCKER_HOST` | The repository's own Docker daemon |
| `{SERVICE}_IP` | Address of each service, such as `POSTGRES_IP` |

Health, repair, timeouts and shutdown behaviour are in [Rediaccfile lifecycle](/en/docs/services-lifecycle).

## Start and stop

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` mounts the repository if needed, starts its Docker daemon, generates the service map from the compose files and runs `up()` in every Rediaccfile. The output then lists the proxy routes for each service, and custom domains appear as the primary URL. 

| Flag | Applies to | Description |
|---|---|---|
| `--no-start` | `up` | Mount and prepare without running `up()` |
| `--no-wait` | `up` | Return once containers start. Health checks finish in the background |
| `--unmount` | `down` | Also stop the Docker daemon and unmount the repository |
| `--skip-router-restart` | both | Do not refresh the proxy routes |

After `up()`, each HTTP service is probed until it accepts connections, so the first request does not meet a proxy 502. The probe gives up after 15 seconds, and `--no-wait` skips it.

## Bulk operations

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` stops the forks as well. `up --all` starts forks only with `--include-forks`, and names each one that it leaves out with the command that starts it.

| Flag | Description |
|---|---|
| `--include-forks` | `up` only: start the forks as well |
| `--dry-run` | Show what would happen |
| `--parallel` | `up` only: run operations in parallel |
| `--concurrency <n>` | `up` only: maximum concurrent operations (default 3) |

## Secrets in compose

Keep real credentials out of compose files and `.env` files in the repository, because forks inherit them. [Repository secrets](/en/docs/repositories-secrets) are injected at deploy time and are not copied to forks.

## Related

- [Rediaccfile lifecycle](/en/docs/services-lifecycle): health, repair, timeouts
- [Privileges and capabilities](/en/docs/services-privileges)
- [Service networking](/en/docs/services-networking)
- [Autostart on boot](/en/docs/services-autostart)
- [Networking](/en/docs/networking) and [The CLI and the server agent](/en/docs/cli-and-server-agent)
