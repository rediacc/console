---
title: "Hub Configuration"
description: "Configure Hub environments with labels: routes, container templates, per-user Docker, limits, hooks, checkpoints and ephemeral mode."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: en
---

# Hub Configuration

All Hub behavior is set with labels on the Hub service. Secrets belong in `hub/.env`, never in labels. For installation, see [Hub](/en/docs/hub).

## Routes

`rediacc.hub.route.<prefix>=<port>` maps `<prefix>.<domain>` to a port on the user's container.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Each prefix also needs a Traefik router that points at the Hub port.

## Container template

| Label | Meaning | Default |
|---|---|---|
| `rediacc.hub.image` | Container image | `--container-image` flag |
| `rediacc.hub.command` | Startup command, `bash -c` compatible | none |
| `rediacc.hub.user` | Container user, non-root recommended | `vscode` |
| `rediacc.hub.workspace` | Workspace mount point | `/workspace` |
| `rediacc.hub.shm_size` | Shared memory in bytes | 1 GB |
| `rediacc.hub.docker` | `per-user` gives each user a dedicated Docker daemon | none |

The command may use `__SERVICE_IP__` (or `${SERVICE_IP}`) for the container's own address. The `__` form avoids premature expansion by compose.

## Per-user Docker

With `rediacc.hub.docker=per-user`, each user gets a dedicated `dockerd`, available as `/var/run/docker.sock` in their container. Users run `docker build` and `docker run` without privileged containers or Docker-in-Docker, and cannot see other users' containers or images. The data-root persists between sessions, so cached images survive idle checkpoints.

## Limits

| Label | Example | Applies to |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 cores) | The container and the user's daemon |
| `rediacc.hub.limits.memory` | `8G` | The container and the user's daemon |

## Multiple templates

Users choose a template at sign-in with `https://code.example.com/_hub/login?template=python`. Changing the template on a later sign-in rebuilds the container. Templates are defined with `rediacc.hub.templates.<name>.<field>`, where the fields are `image`, `command` and `user`. `rediacc.hub.template` names the default.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

The flat `rediacc.hub.image` and `rediacc.hub.command` labels define the implicit default template.

## Lifecycle hooks

Hooks run in the container as the container user.

| Label | Runs |
|---|---|
| `rediacc.hub.hook.on_create` | After the container is first created |
| `rediacc.hub.hook.checkpoint.pre_dump` | Before a checkpoint, to stop processes that cannot be checkpointed (X server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | After a restore, to restart them |

## Checkpoint and idle timeout

Start the Hub with `--checkpoint` and a non-zero `--idle-timeout`. Idle containers are then checkpointed and the user's daemon stops. The next sign-in restores open files, processes and terminal sessions in seconds. After three consecutive checkpoint failures for a user, the Hub falls back to stopping and recreating that user's container. `--idle-timeout=0` keeps containers running indefinitely.

## Ephemeral mode

`rediacc.hub.mode=ephemeral` gives a clean environment at every sign-in, for demos, training or CI. The workspace is RAM-backed and the container is removed on stop. The default, `persistent`, keeps the workspace.

## Related

- [Hub](/en/docs/hub)
- [Hub OAuth](/en/docs/hub-oauth)
- [Hub operations](/en/docs/hub-operations)
