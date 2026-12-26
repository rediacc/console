---
title: Architecture
description: What Rediacc gives each repository - the CLI and the server agent, an isolated Docker daemon and encryption per repository, and where configuration lives
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: en
---

# Architecture

Rediacc has two parts that talk over SSH: the `rdc` CLI on the operator's workstation and the Rediacc agent on each server. This page covers how they divide the work, what isolation each repository gets and where configuration lives.

## Full stack

Traffic flows from the internet through a reverse proxy into the repositories on a server. Each repository is its own isolated unit:

- **Its own Docker daemon.** Containers, images, networks and volumes belong to one repository.
- **Its own private network range.** Each service gets its own address, and containers of different repositories cannot reach each other.
- **Its own encryption key.** The repository is encrypted at rest, and the key is kept in the customer's config.

The reverse proxy (Traefik) discovers running containers across all repositories and routes public traffic to them, with no manual proxy configuration. See [Networking](/en/docs/networking).

## Two tools

- **rdc** runs on macOS, Linux or Windows. It reads the local config, connects to servers over SSH and drives the Rediacc agent.
- **The Rediacc agent** runs on the server with root privileges. It manages encrypted repositories, their Docker daemons, service orchestration and the reverse proxy. `rdc` installs it and keeps it up to date.

Every `rdc` command does its work over SSH, so there is no need to SSH in manually. For a rule of thumb on the two parts, see [The CLI and the server agent](/en/docs/cli-and-server-agent). For a local test cluster, see [Experimental VMs](/en/docs/experimental-vms).

## The rediacc user

`rdc machine setup` creates a system user `rediacc` that owns repository files and runs Rediaccfile functions. Nobody logs in as it. `rdc` connects as the configured SSH user (for example `deploy`), and repository work runs as `rediacc`.

1. The SSH user needs `sudo` privileges.
2. All repository data is owned by `rediacc`, whichever SSH user manages it.
3. `up()` and `down()` in a Rediaccfile run as `rediacc`.

## Docker isolation

When a repository starts, it gets a dedicated Docker daemon:

- Containers of different repositories cannot see each other.
- Each repository has its own image cache, networks and volumes.
- The host's own Docker daemon, if any, stays separate.

Rediaccfile functions and repository shells reach the right daemon automatically, with `DOCKER_HOST` already set. The daemon's data lives inside the encrypted repository, so it is isolated from the host and from other repositories.

An AI agent that enters a repository with `rdc term connect <repo>` gets the same isolation: an unprivileged `rediacc` session confined to that repository and its one daemon. The fork-first workflow gives each task its own fork, so the agent never touches a grand (production) repository. See [AI Agent Safety & Guardrails](/en/docs/ai-agents-safety).

## Configuration structure

All CLI state is one JSON file under `~/.config/rediacc/`, such as `rediacc.json`. The default config is created on first use, and `rdc config init <name>` creates a named one. Direct SSH needs no external service. Optional [encrypted config sync](/en/docs/config-storage) stores the same file per team. Its sections and safe editing are on [Configuration structure](/en/docs/architecture-config).

## More detail

- [Storage and encryption](/en/docs/architecture-storage), encrypted repositories, storage backends and Kubernetes repositories
- [Configuration structure](/en/docs/architecture-config), the config file and how to edit it

## Related

- [The CLI and the server agent](/en/docs/cli-and-server-agent)
- [Server Reference](/en/docs/server-reference)
- [Security Model](/en/docs/security-model)
