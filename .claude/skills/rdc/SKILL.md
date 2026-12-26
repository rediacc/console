---
name: rdc
description: Rediacc CLI for managing machines, repositories, and deployments over SSH. Use when provisioning VMs, deploying apps, managing containers, syncing files, or operating remote infrastructure.
user-invocable: false
---

# rdc — Rediacc CLI

`rdc` manages machines, encrypted repositories, and deployments over SSH.

## How to run

In development: `./rdc.sh <command>` (builds deps, runs via tsx, ~5s startup overhead). In production: `rdc <command>` directly.

Each `./rdc.sh` invocation has bootstrap overhead. Chain independent commands with `&&` or `;` to minimize total invocations.

## Command reference

For complete command syntax and options, see [reference.md](reference.md) (auto-generated from CLI — do not edit manually).

Every command also supports `--help`:
```
./rdc.sh <command> --help
```

## Command groups

| Group | Purpose | Details |
|-------|---------|---------|
| `ops` | Local VM provisioning | [ops.md](ops.md) |
| `config` | Machine registration, SSH, setup | [config.md](config.md) |
| `repo` | Repository lifecycle, backup, sync, snapshots | [repositories.md](repositories.md) |
| `repo push/pull` | Backup, restore, machine-to-machine transfer | [backup.md](backup.md) |
| `repo sync` | File transfer to/from repos | [sync.md](sync.md) |
| `repo tunnel` | SSH port-forward tunnel to container ports | — |
| `backup` | Backup strategies, scheduling, restore | [backup.md](backup.md) |
| `machine` | Machine registration, setup, inspection | [machines.md](machines.md) and [config.md](config.md) |
| `datastore` | Named, movable storage pools; instant fork | [datastore.md](datastore.md) |
| `term` | SSH terminal access | [terminal.md](terminal.md) |
| containers | High-level container commands | [execution.md](execution.md) |
| `vault` | Config sync to the account server | [config-storage.md](config-storage.md) |

## Key patterns

- **Refs, not flags**: The thing a command acts on is a positional ref. A repo ref
is `name`, `name:tag` for a fork, and optionally `name@machine` / `name:tag@machine` to assert where it lives. A bare `name` is the grand (production) repo.
- **The machine is derived**: `rdc repo up shop` finds shop's machine from config.
Only commands that name a not-yet-placed thing still take `-m <machine>` (`repo create`, `datastore create`) or take it as a batch filter (`repo up --all -m <machine>`).
- **`--debug`**: Verbose output for troubleshooting.
- **`--dry-run`**: Preview without executing (supported by repo and sync commands).
- **`--output json`**: Machine-readable output (global option).

## Typical workflow

1. **Provision** VMs or register existing machines → see [ops.md](ops.md) and [config.md](config.md)
2. **Create** a repository on a machine → see [repositories.md](repositories.md)
3. **Upload** application files → see [sync.md](sync.md)
4. **Deploy** with `repo up` → see [repositories.md](repositories.md)
5. **Verify** with `machine status --containers` and `repo logs` → see [machines.md](machines.md) and [execution.md](execution.md)

## Quick-start: Deploy an app to an ops VM

If VMs are already running and machine is registered, these 4 commands deploy an app. Substitute names as needed:

```bash
# 1. Create encrypted repo (takes ~25s for LUKS format, leaves volume mounted and ready)
#    `repo create` still takes -m: the repo does not exist yet, so it has no machine to derive.
rdc repo create <app-name> -m <machine> --size 2G

# 2. Upload your app files (Rediaccfile + docker-compose.yaml + any app code)
rdc repo sync upload <app-name> --local <path-to-app-dir>/

# 3. Deploy (runs Rediaccfile up, starts containers)
rdc repo up <app-name>

# 4. Verify (~5s after deploy for first output)
rdc machine status <machine> --containers
rdc repo logs <app-name> -c <container-name> --lines 20
```

For first-time setup (new VMs), see prerequisites in [ops.md](ops.md) and [config.md](config.md).

## Quick-start: Bring an existing app into a repo

`repo import-check` is the first step for an app that runs outside Rediacc. It only reads the source and runs none of the steps it prints.

```bash
rdc machine add <source> --ip <ip> --user <user>        # no `machine setup`: nothing is installed on a source
rdc repo import-check -m <source> --to <machine> -o json      # or --path <dir> for a source tree, or neither for this computer
```

1. Read `data.apps[]`. `verdict` is `ready`, `needs-changes`, `needs-container`, `cannot-move` or `unknown`; `reasons[].code` and `changes[].code` are stable, the messages are English.
2. Tell the user the verdicts and everything in `notSeen`. Never turn `unknown` into a guess: name what was missing.
3. For `ready` and `needs-changes`, follow `plan.steps` in order. Write `plan.rediaccfile` as the Rediaccfile, make the `changes` in a copy of the compose file, and use `plan.compose` when the app has none.
4. A step with `changesSource: true` stops or starts the app on the source. Ask the user before each one, and never copy a running database's files.
5. A step with `agentOptIn: true` needs the human opt-in described under "Security". Ask for it, do not work around it.
6. Secrets are reported by name only. Ask the user to put the values in place, and do not read them from the source.
7. `needs-container` means an image and a compose file have to be made first. Then check the result with `--path`.
8. A Windows machine is not inspected. Work through `checklist` with the user, and check each source tree with `--path`.

## Quick-start: Push a repo to another machine

```bash
# Migration (same identity). A pushed copy lands on the target as a backup ARTIFACT,
# so it is booted with `backup restore` — that is where --up lives; `repo push` has no --up.
rdc repo push <repo> --to <target>
rdc backup restore <repo>@<target> --as <repo> -m <target> --up

# Independent fork to another machine (the fork inherits the parent's encryption key)
rdc repo fork <repo> --tag <tag>
rdc repo push <repo>:<tag> --to <target>
rdc backup restore <repo>:<tag>@<target> --as <repo> -m <target> --up
```

## Quick-start: Copy or move to another machine

```bash
# Checkpoint + push (captures process memory + disk state, source keeps running).
# The checkpoint rides along with the artifact; `backup restore --up` boots from it.
rdc repo push <repo> --to <target> --checkpoint
rdc backup restore <repo>@<target> --as <repo> -m <target> --up

# Or move the repo outright (two-phase, minimal downtime, placement follows).
# migrate does not take --checkpoint for now: the app starts fresh from its disk.
rdc repo migrate <repo> --to <target>
```

The memory image is put back only when nothing has run on the disk since it was taken. Otherwise the app starts from its disk, and rdc says so.

## Quick-start: Same-machine fork with CRIU

```bash
# Fork with live state: app continues from checkpoint, DB starts fresh.
# Forks are mounted automatically on first `repo up`; there is no separate `repo mount`.
rdc repo fork <repo> --tag <tag> --checkpoint
rdc repo up <repo>:<tag>
```

## Quick-start: Stop and start again

```bash
rdc repo down <repo>    # Stops; --checkpoint is not accepted for now
rdc repo up <repo>      # Starts from the disk
```

Requires `rediacc.checkpoint=true` label on containers to checkpoint. See [backup.md](backup.md) for full CRIU details, label setup, and troubleshooting.

## Quick-start: Instant fork with Ceph (zero data transfer)

```bash
# 1. Create an rbd-backed datastore (one-time; ops pool is rediacc_rbd_pool)
rdc datastore create ds-prod -m <machine> --backend rbd --size 100G --pool rediacc_rbd_pool

# 2. Attach it to the machine that will hold it
rdc datastore attach ds-prod --to <machine>

# 3. Fork it and hand the fork to another machine (Ceph clone is instant, size-independent).
#    A fork must say where its writes go: local (ephemeral overlay) or ceph (durable clone).
rdc datastore fork ds-prod --tag <tag> --attach-to <target> --writes local

# 4. Clean up when done. A --writes local fork has nowhere to write back to,
#    so detaching it throws the overlay away and needs --discard.
rdc datastore detach ds-prod:<tag> --discard
```

Requires a Ceph cluster (provisioned by `rdc ops up`). See [datastore.md](datastore.md) for full details.

## Quick-start: SSH tunnel to a container port

```bash
# Tunnel a container's port to localhost (e.g. database access from local tools)
rdc repo tunnel <repo> -c <container> --port 5432

# Auto-detect container and port (when repo has a single running container)
rdc repo tunnel <repo>

# Map to a different local port
rdc repo tunnel <repo> -c <container> --port 5432 --local 15432
```

Keeps the tunnel open until Ctrl+C. Requires the container to have a `rediacc.service_ip` label (assigned automatically by renet).

## Prerequisites for ops VMs (READ FIRST)

Before ANY operation on ops-provisioned VMs, the CLI must have the correct SSH key:

```bash
rdc config ssh set --key ~/.renet/staging/.ssh/id_rsa
```

This is required because ops VMs trust a staging key, not your default SSH key. Without this, all remote operations (setup-machine, repo create, repo push, sync, etc.) will fail with "All configured authentication methods failed".

Each target machine must also be registered and set up:
```bash
rdc machine add <name> --ip <ip> --user <username>
rdc machine setup <name>
```

See [config.md](config.md) for full details.

## Security — Agent guards

- **One decision, opt-in AND ceiling**: the CLI, the local MCP server (`rdc mcp serve`), the remote MCP server, `--proxy` and the web console ask one decision function. An agent acts only where BOTH the policy ceiling (org policy narrowed by team policy; owners and admins allowed, members not, when no policy record exists) AND a human opt-in allow it. Forks need no opt-in; grand (original) repos and cluster ops do. Refusals carry a stable code (`POLICY_DENIED`, `GRAND_REPO_DENIED`, `CLUSTER_OPS_DENIED`, `AGENT_OPT_IN_MISSING`, `FORK_BLOCKED`, `AGENT_BLOCKED`, `CONFIRMATION_REQUIRED`); branch on the code.
- **Local opt-in**: `REDIACC_ALLOW_GRAND_REPO=<repo-name>`, a comma-separated list (`repo1,repo2`), or `*` for all repos, exported before the agent starts; the local MCP server's child `rdc` inherits it. **Remote opt-in**: the grant behind a remote MCP URL carries its own grand-repo and cluster opt-ins, set by a human in the account UI. Neither widens the policy ceiling.
- **Destructive grand changes ask first**: an agent cleared for, say, `repo delete` on a grand gets `CONFIRMATION_REQUIRED`; ask the user, then retry (MCP: elicitation or the `confirm` argument; CLI: the user reruns with `--confirm-grand <repo>`).
- **No whole-config edit**: `rdc config edit` (interactive, `--apply`, `--reveal`) is refused to agents with no override. Inspect with `rdc config edit --dump --redacted`; change one field with `rdc config field set --pointer <p> --current <old> --new <new>`, and a secret through stdin with `-` instead of the value. `--rotate-secret` and `config field rotate` count only for a human at a terminal.
- **Per-repo SSH keys + server-side sandbox**: Each repo has its own SSH key with `command="renet sandbox-gateway <name>"` in `authorized_keys`. Every SSH session (term, VS Code, sync) is sandboxed server-side with Landlock filesystem restrictions, OverlayFS home overlay, and per-repo TMPDIR. Cross-repo access blocked by the kernel. `.envrc` auto-loaded for Docker access.
- **Machine-level SSH**: Direct machine access (`rdc term connect <machine>`, where the target is a machine name rather than a repo ref) is blocked for agents unless `REDIACC_ALLOW_GRAND_REPO=*` is set. A comma-separated repo list does not unlock machine-level access, only `*` does (including `*` appearing inside a list such as `repo1,*,repo2`).
- **Cluster/datastore verbs are blocked for agents**: `cluster create/destroy/scale/install/fork/migrate` and `datastore create/fork/...` need `REDIACC_ALLOW_CLUSTER_OPS=<cluster>`, a comma-separated list, or `*` (`*` is required for `cluster create` and datastore creation, which have no existing cluster yet). Note `repo create`/`repo migrate` sit behind `REDIACC_ALLOW_GRAND_REPO`, a SEPARATE variable, so infra work usually needs BOTH.
- **The local opt-ins are ANCESTRY-VERIFIED**: they must be exported in the terminal that LAUNCHES the agent session. An export from inside the session (or handed to a sub-agent) is rejected by design; do not retry or work around it. When a task needs a blocked verb, fail early with a message asking the operator to export the variable(s) and restart the session, or to run the command themselves. `rdc run` stays blocked in agent mode regardless of any override.

## Operational details

- **Router watchdog**: The renet router includes a watchdog that auto-recovers stopped containers based on restart policies saved in `.rediacc.json`.
- **Operation timing**: Remote operations show step-by-step timing (`Completed in X.Xs (total: Y.Ys)`).

## Important conventions

- **Never use raw SSH, SCP, or `rdc term connect -c` as a workaround** — `rdc` has dedicated commands for all remote operations. If a command fails, report it as a bug rather than working around it with `term connect -c` or raw docker/runc commands.
- **Never use `rdc term connect -c` to run docker commands**. Use `rdc machine status <machine> --containers`, `rdc repo logs`, `rdc repo exec`, etc. See [terminal.md](terminal.md) for the complete list of what NOT to use `term` for.
- Repositories use `renet compose` (not `docker compose`). Renet injects network isolation, host networking, and per-service loopback IPs.
- Each repository gets an isolated Docker daemon, encrypted LUKS volume, and dedicated IP range.
- The "Proxy is not running" warning during `repo up` is informational and does not affect functionality.
- If a `rdc` command fails or doesn't do what you expect, **report the exact error** — do not attempt manual fixes via SSH.
