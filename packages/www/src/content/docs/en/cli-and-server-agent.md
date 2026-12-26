---
title: "The CLI and the server agent"
description: "What runs on the workstation, what runs on the server, and why everyday work needs only rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: en
---

# The CLI and the server agent

Rediacc has two parts. The `rdc` CLI runs on the workstation, and the Rediacc agent runs on each server. Only `rdc` is installed by hand. Every task is started from `rdc`.

| | rdc | Rediacc agent |
|---|-----|-------|
| **Runs on** | The workstation | Each server |
| **Connects via** | SSH | Receives work from `rdc` |
| **Used by** | Everyone | Driven by `rdc`, nothing to operate by hand |
| **Install** | Installed by hand | Installed and kept up to date by `rdc` |

> Day-to-day work happens entirely in `rdc`.

## How They Work Together

Each `rdc` command does the whole job from the workstation:

1. Reads the local config (`~/.config/rediacc/rediacc.json`)
2. Connects to the server over SSH
3. Updates the Rediacc agent on the server if a newer version is needed
4. Runs the operation on the server
5. Returns the result to the terminal

No manual SSH session and no server-side install step are part of the workflow.

## Use `rdc` for Normal Work

All common tasks go through `rdc` on the workstation:

```bash
# Set up a new server
rdc machine setup server-1

# Create and start a repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Stop a repository
rdc repo down my-app

# Check machine health
rdc machine health server-1
```

See the [Quick Start](/en/docs/quick-start) for a full walkthrough.

For an interactive shell on a server, `rdc term connect server-1` opens one. A small set of commands for working directly on the server, such as emergency recovery when the workstation cannot connect, is listed in [Server Reference](/en/docs/server-reference). They need root privileges (`sudo`).

## Experimental: `rdc ops` (Local VMs)

`rdc ops` manages a local VM cluster on the workstation:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Runs through the local adapter.

These commands run locally, not over SSH. See [Experimental VMs](/en/docs/experimental-vms) for full documentation.

## Rediaccfile Note

A `Rediaccfile` starts and stops its services with `renet compose -- ...`, a command of the Rediacc agent. Rediaccfile functions run on the server, where the agent is already installed, so the same file works on every machine.

From the workstation, start and stop workloads with `rdc repo up` and `rdc repo down`.
