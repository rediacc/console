---
title: "Tools"
description: "Sync files, open terminals, tunnel ports and connect VS Code to machines and repositories over SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: en
---

# Tools

Four commands cover day-to-day work on machines and repositories: `repo sync` moves files, `term` opens shells, `repo logs` and `repo exec` reach containers, and `vscode` opens an editor. All of them run over SSH and need no agent on the server. CLI self-updates are in [Installation](/en/docs/installation).

## Sync files

`repo sync` uses rsync over SSH. Remote paths are relative to the repository mount.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` accepts several paths on upload. `--remote` and `--remote-file` are mutually exclusive, and `--remote-file` takes exactly one local file.

| Option | Description |
|--------|-------------|
| `--dry-run` | Preview changes without transferring |
| `--mirror` | Delete extra files at the destination; directory sources only |
| `--verify` | Verify checksums after transfer |
| `--exclude <patterns...>` | Skip matching paths |

## Open a terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

A machine name opens a shell on the server. A repository name opens a shell inside the repository sandbox, with `DOCKER_HOST` set to the repository's own daemon, so `docker ps` lists only its containers. `-c` runs one command and exits.

## Reach containers

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Both commands name the container with `-c`. `repo logs` also takes `--lines <n>` and `--timestamps`. `repo exec` takes `-i` to keep stdin open, which a shell needs, and `-u <user>`.

Container state across a machine comes from `rdc machine status server-1 --containers`.

## Forward a port

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

The tunnel opens a local port that reaches the container. Without `--port`, the command detects the port of a single running container.

## Use VS Code

Install the [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) extension, then:

```bash
rdc vscode connect my-app
```

The command finds VS Code, writes the SSH configuration, and opens a Remote SSH window at the repository path. Related commands:

`rdc vscode list` shows the connections it created, `rdc vscode cleanup` removes them (`--all` for every one) and `rdc vscode check` verifies VS Code and the extension.

### VS Code in the browser

Without a local VS Code, serve the editor from inside the repository sandbox and open it in any browser:

```bash
rdc vscode connect my-app --browser
```

The editor server is installed on the machine once and runs inside the sandbox, so the file tree and terminal see exactly what the repository sees. An SSH tunnel and a per-session URL open the browser. The server keeps running after the tunnel closes, so a reconnect reuses it. Manage it with `rdc vscode serve status my-app` and `rdc vscode serve stop my-app`.

| Option | Description |
|--------|-------------|
| `--no-open` | Print the URL instead of opening the browser |
| `--url-only` | Print one URL line for scripts and hold the tunnel |
| `--server-provider <id>` | `openvscode` (default) or `code-server` |
| `--server-archive <file>` | Install from a tarball already on the machine, with no internet |

## Related

- [Repositories](/en/docs/repositories)
- [The CLI and the server agent](/en/docs/rdc-vs-renet)
- [Cheat Sheet](/en/docs/rdc-cheat-sheet)
- [Troubleshooting](/en/docs/troubleshooting)
