---
title: "Server Reference: Commands"
description: "The renet commands for repositories, compose, daemons, proxy, status, checkpoints and maintenance on a server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: en
---

# Server Reference: Commands

`renet` is the server-side binary and needs root (`sudo`). Most tasks have an `rdc` equivalent that handles credentials and machine resolution, and is preferred from a workstation. Run `renet <command> --help` for every flag. For layout and workflows, see [Server Reference](/en/docs/server-reference).

## Repositories

| Task | Command |
|---|---|
| List | `renet repository list` |
| Details | `renet repository status --name {uuid}` |
| Create | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Start (mount, then `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Stop (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Fork (instant, copy-on-write) | `renet repository fork --name {uuid} --tag {tag}` |
| Grow while running | `renet repository expand --name {uuid} --size 4G` |
| Delete with all data | `renet repository delete --name {uuid} --network-id {id}` |

## Compose and Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Run compose from the directory that contains `docker-compose.yml`.

## Status

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemons

Each repository has its own Docker daemon:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Proxy

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

Routes come from container labels. See [Networking](/en/docs/networking).

## Checkpoints

Checkpoints save the state of running containers (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Backups

Use `rdc backup snapshot` and `rdc repo push` or `rdc repo pull` instead of the `renet backup` commands, since they manage credentials and machine resolution. See [Backup & Restore](/en/docs/backup-restore).

## Maintenance

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Filesystem sandbox

SSH sessions into a repository run inside a Landlock filesystem sandbox. `renet sandbox-exec --detect` reports whether the kernel supports it.

## Hub

`renet hub` installs and manages per-user environments. See [Hub](/en/docs/hub).

## Related

- [Server Reference](/en/docs/server-reference)
- [Server Reference: storage](/en/docs/server-reference-storage)
- [rdc vs renet](/en/docs/rdc-vs-renet)
