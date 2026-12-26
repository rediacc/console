---
title: "Troubleshooting: Docker"
description: "Fix containers on the wrong Docker daemon, containers with no network, and a repository daemon that fails after a Rediacc agent upgrade."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: en
---

# Troubleshooting: Docker

Each repository runs its own Docker daemon, isolated from the host and from other repositories. Most Docker surprises come from talking to the wrong daemon or from that isolation.

## Docker commands use the wrong daemon

Each repository has its own Docker daemon. Run Docker commands through the repository shell, which selects the right daemon:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Containers that appear on the host's own Docker usually come from `sudo docker` in a Rediaccfile. `sudo` drops the environment that selects the repository daemon, and Rediacc blocks the call. Remove `sudo`: Rediaccfile functions already run with the privileges they need.

## No network inside `docker run`

A container started with plain `docker run` inside a repository shell has no routable network, so `apt update`, `pip install` and `curl` fail on DNS. This is intentional: repositories are isolated from each other, and services started with `renet compose` get their own addresses. For a one-off container, add `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

For production services, use a Rediaccfile ([Services](/en/docs/services)).

## Daemon fails after a Rediacc agent upgrade

The repository's Docker configuration is rebuilt on every start, so no migration is needed. Restart the repository daemons onto the installed version, one repository at a time. This restarts each repository's containers:

```bash
rdc machine restart-services server-1 --include-docker
```

If one repository still fails, stop and start it, then read the machine's findings:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Related

- [Troubleshooting](/en/docs/troubleshooting)
- [Services](/en/docs/services)
