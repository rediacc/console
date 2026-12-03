---
title: Architecture
description: How Rediacc works - the rdc and renet split, isolated Docker daemons per repository, and where state lives
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: en
---

# Architecture

Rediacc is two tools that talk over SSH: `rdc` on the operator's workstation and `renet` on each server. This page covers how they divide the work, how repositories are isolated and where configuration lives.

## Full stack

Traffic flows from the internet through a reverse proxy into isolated Docker daemons, each backed by encrypted storage.

![Full Stack Architecture](/img/arch-full-stack.svg)

Each repository gets its own Docker daemon, loopback IP subnet (a /26, 64 addresses) and LUKS-encrypted BTRFS volume. A route server discovers running containers across all daemons and feeds routing to Traefik.

## Two tools

![Two-Tool Architecture](/img/arch-two-tool.svg)

- **rdc** runs on macOS, Linux or Windows. It reads the local config, connects to servers over SSH and invokes renet.
- **renet** runs on the server with root privileges. It manages encrypted disk images, Docker daemons, service orchestration and the reverse proxy.

Every `rdc` command becomes an SSH call that runs renet on the server, so there is no need to SSH in manually. For a rule of thumb on which tool to use, see [rdc vs renet](/en/docs/rdc-vs-renet). For a local test cluster, see [Experimental VMs](/en/docs/experimental-vms).

## The rediacc user

`rdc machine setup` creates a system user `rediacc` (UID 7111, shell `/sbin/nologin`) that owns repository files and runs Rediaccfile functions. Nobody logs in as it. `rdc` connects as the configured SSH user (for example `deploy`), and renet runs repository work as `rediacc` through `sudo`.

1. The SSH user needs `sudo` privileges.
2. All repository data is owned by `rediacc`, whichever SSH user manages it.
3. `up()` and `down()` in a Rediaccfile run as `rediacc`.

## Docker isolation

When a repository mounts, renet starts a dedicated Docker daemon for it, with its own socket named by the repository's network ID:

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Containers of different repositories cannot see each other.
- Each repository has its own image cache, networks and volumes.
- The host's own Docker daemon, if any, stays separate.

Rediaccfile functions get `DOCKER_HOST` set to the right socket automatically. The daemon's data lives inside the repository's encrypted mount, so it is isolated from the host and from other repositories.

An AI agent that enters a repository with `rdc term connect <repo>` gets the same isolation: an unprivileged `rediacc` session in its own mount namespace, scoped to that one daemon. The fork-first workflow adds a per-task copy-on-write fork, so the agent never touches a grand (production) repository. See [AI Agent Safety & Guardrails](/en/docs/ai-agents-safety).

## Configuration structure

All CLI state is one JSON file under `~/.config/rediacc/`, such as `rediacc.json`. The default config is created on first use, and `rdc config init <name>` creates a named one. Direct SSH needs no external service. Optional [encrypted config sync](/en/docs/config-storage) stores the same file per team. Fields, buckets and safe editing are on [Configuration structure](/en/docs/architecture-config).

## More detail

- [Storage and encryption](/en/docs/architecture-storage), LUKS repositories, storage backends and Kubernetes repositories
- [Configuration structure](/en/docs/architecture-config), the config file and how to edit it

## Related

- [rdc vs renet](/en/docs/rdc-vs-renet)
- [Server Reference](/en/docs/server-reference)
- [Security Model](/en/docs/security-model)
