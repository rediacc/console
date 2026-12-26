---
title: RDC CLI Cheat Sheet
description: "Quick reference for the rdc commands used on every deployment. Add --help to any command for the full option set."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: en
---

# RDC CLI Cheat Sheet

The commands that come up on every deployment, grouped by task. A repository is named by a ref: `name`, `name:tag` for a fork, optionally `name@machine`. Backup and migration commands are on [Backup Cheat Sheet](/en/docs/rdc-cheat-sheet-backup). Run any command with `--help` for every option.

## Repository lifecycle

| Command | Description |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Create a repository |
| `rdc repo up <repo>` | Mount and deploy a repository |
| `rdc repo down <repo>` | Stop a repository; `--unmount` also locks it |
| `rdc repo list [-m <machine>]` | List repositories |
| `rdc repo fork <repo> --tag <tag>` | Near-instant fork that shares unchanged data; `--up` starts it |
| `rdc repo promote <repo>:<tag>` | Promote a validated fork to production |
| `rdc repo resize <repo> --size <size>` | Resize a stopped repository; `repo expand` grows a running one |
| `rdc repo delete <repo>` | Delete a repository |

## Per-repo secrets

Write-only deploy-time credentials. `get` returns a digest, never the value. Forks inherit no secrets, so set them on the fork explicitly. See [Repositories](/en/docs/repositories-secrets).

| Command | Description |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Create a secret, with the value from stdin; `--mode env\|file` picks delivery |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Take a secret out, with its value from stdin as the proof; then set the new one. `--rotate-secret` skips the check and is audited |
| `rdc repo secret list <repo>` | Names and delivery modes |
| `rdc repo secret get <repo> --key <KEY>` | Digest and mode |
| `rdc repo secret unset <repo> --key <KEY> --current <prev>` | Delete a secret |

## Machines

| Command | Description |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Register a machine |
| `rdc machine setup <machine>` | Provision a machine |
| `rdc machine status <machine>` | Full status; add `--system`, `--containers`, `--repositories`, `--services`, `--network` or `--block-devices` to narrow |
| `rdc machine prune <machine>` | Remove orphaned resources; `--dry-run` previews |
| `rdc machine deprovision <machine>` | Destroy a cloud-provisioned machine |

## Terminal, containers and sync

| Command | Description |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Shell on a machine, or inside a repository |
| `rdc term connect <repo> -c "<command>"` | Run one command and exit |
| `rdc repo sync upload <repo> --local <paths...>` | Upload files or directories |
| `rdc repo sync download <repo> --local <dir>` | Download a directory |
| `rdc repo logs <repo> -c <container> --follow` | Stream container logs |
| `rdc repo exec <repo> -c <container> -- <command>` | Run a command in a container; `-i` for a shell |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Forward a container port |
| `rdc vscode connect <repo>` | Remote SSH session; `--browser` serves the editor in a browser |

## Configuration

| Command | Description |
|---------|-------------|
| `rdc config init <name>` | Create a named config |
| `rdc config list` | List configs; `show` and `current` inspect |
| `rdc --config <name> <command>` | Run with a named config |
| `rdc doctor` | Check the toolchain and setup |

## Feedback

| Command | Description |
|---------|-------------|
| `rdc feedback report --last` | Preview a report from the newest failed command; `--yes` sends it |
| `rdc feedback list` | Track reports |

## Related

- [Backup Cheat Sheet](/en/docs/rdc-cheat-sheet-backup)
- [CLI Reference](/en/docs/cli-application)
- [Tools](/en/docs/tools)
- [Troubleshooting](/en/docs/troubleshooting)
