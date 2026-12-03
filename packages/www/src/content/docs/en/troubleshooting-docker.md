---
title: "Troubleshooting: Docker"
description: "Fix containers on the wrong Docker daemon, containers with no network, and a repository daemon that fails after a renet upgrade."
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

A container started with plain `docker run` inside a repository shell has no routable network, so `apt update`, `pip install` and `curl` fail on DNS. This is intentional: repositories are isolated from each other, and services use host networking through `renet compose`. For a one-off container, add `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

For production services, use a Rediaccfile ([Services](/en/docs/services)).

## Daemon fails after a renet upgrade

The repository's Docker configuration is regenerated on every start, so no migration is needed. Restart the daemon service on the machine and read the journal if it still fails:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

The network ID appears in `rdc repo status my-app@server-1`.

## Related

- [Troubleshooting](/en/docs/troubleshooting)
- [Services](/en/docs/services)
