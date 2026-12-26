---
title: "Server Reference: Commands"
description: "The rdc commands for repositories, compose, daemons, proxy, status, checkpoints and maintenance on a server, and the few commands run on the server itself."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: en
---

# Server Reference: Commands

Every server task has an `rdc` command that runs from the workstation, handles credentials and resolves the machine. A few commands run on the server itself, inside a Rediaccfile or in a root shell opened with `rdc term connect`. Run any command with `--help` for every flag. For workflows, see [Server Reference](/en/docs/server-reference).

## Repositories

| Task | Command |
|---|---|
| List | `rdc repo list -m server-1` |
| Details | `rdc repo status my-app` |
| Create | `rdc repo create my-app -m server-1 --size 2G` |
| Start (mount, then `up()`) | `rdc repo up my-app` |
| Stop (`down()`) | `rdc repo down my-app` |
| Fork (ready in seconds, whatever the size) | `rdc repo fork my-app --tag {tag}` |
| Grow while running | `rdc repo expand my-app --size 4G` |
| Delete with all data | `rdc repo delete my-app` |

## Compose and Docker

Inside a Rediaccfile, `up()` and `down()` start and stop services with `renet compose`, a command of the Rediacc agent on the server:

```bash
renet compose -- up -d
renet compose -- down
```

From the workstation, read logs and run commands in a container with `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Run compose from the directory that contains `docker-compose.yml`.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemons

Each repository has its own Docker daemon, started and stopped with the repository:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

On the server, `sudo renet proxy status`, `sudo renet proxy routes` and `sudo renet proxy health` report the proxy, its routes and their health. Routes come from container labels. See [Networking](/en/docs/networking).

## Checkpoints

A checkpoint saves the state of running containers, so a fork or restore can resume them where they were. Capture one while forking:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

The fork resumes the saved processes on its first `rdc repo up`. The memory image is put back only when nothing has run on the disk since it was taken. Otherwise the app starts from its disk, and rdc says so. See [Live Migration Rules](/en/docs/rules-of-rediacc-criu).

## Backups

Use `rdc backup snapshot` and `rdc repo push` or `rdc repo pull`. They manage credentials and machine resolution. See [Backup & Restore](/en/docs/backup-restore).

## Maintenance

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Filesystem sandbox

Shell sessions opened into a repository, with `rdc term connect my-app` or `rdc vscode connect my-app`, are confined to that repository's files. The confinement is applied by the server, with nothing to configure.

## Hub

`renet hub` installs and manages per-user environments on the server. See [Hub](/en/docs/hub).

## Related

- [Server Reference](/en/docs/server-reference)
- [Server Reference: storage](/en/docs/server-reference-storage)
- [The CLI and the server agent](/en/docs/cli-and-server-agent)
