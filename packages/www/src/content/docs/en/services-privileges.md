---
title: "Privileges and capabilities"
description: "What Rediaccfile functions may do, how an operator grants more, and which capability labels containers can request."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: en
---

# Privileges and capabilities

`up()` and `down()` run as the universal user (`rediacc`), not as root, inside a sandbox that limits where they can read and write. The environment is built for the function: the variables listed in [Services](/en/docs/services), the repository's `REDIACC_SECRET_*` values and a minimal `PATH`. `sudo` is unavailable in every case. A machine whose kernel lacks the sandbox refuses `up()` and `down()` instead of running them unconfined.

## What fails and how to fix it

When a line needs more than the default, it fails with the sandbox's error. The journal and the CLI print the matching Rediaccfile line together with the grant command.

| A Rediaccfile does | It sees | Fix |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Drop `sudo`. The step either needs no root or needs a grant |
| `chown` or `rm -rf` of a directory a container owns | `Operation not permitted` | Run the step in a one-shot container as root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Writes `.env` or other files in the mount | Works, files belong to the universal user | None |
| Reads a protected system path or a block device | `Permission denied` | Ask an operator for a path grant |
| Reads a file secret directly | `Permission denied` | Use compose `secrets:` or an env-mode secret |
| `nvidia-smi` with no device grant | The device is missing | Grant the device, see [GPUs](/en/docs/gpu) |
| `sysctl -w` | `Permission denied` | Set it once on the machine as an administrator |

## Grant more access

Only an operator grants access, from outside the repository:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` adds one path, read-only unless `:rw` is given. The machine refuses a path that reaches another repository, the datastore or Rediacc's own configuration.
- `--root` runs the functions as root with no privilege drop. A cold backup refuses such a repository.
- An agent cannot give `--root` unless the operator set `REDIACC_ALLOW_GRAND_REPO` before the agent started.
- A fork starts with no grant.

## Declare what a Rediaccfile needs

A comment line states a requirement. It is a request only and grants nothing:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` compares the declaration with the grants. When one is missing, `up()` is refused before any line runs and the message prints the exact grant command. `down()` never checks it, so an edited comment cannot block an operator's `repo down`. `machine converge` skips such a repository as `needs_lifecycle_grant`.

## Capability labels

Containers start with a minimal set of Linux capabilities. A service asks for more with a compose label:

| Label | Grants | Use for |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | CRIU checkpoint and restore. `--checkpoint` is not accepted in this version. See [Live Migration Rules](/en/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` and `/dev/net/tun` | A WireGuard client inside the container |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Every service uses host networking, so confine a WireGuard tunnel to an in-container network namespace to keep it from changing the host's routing. Options such as `privileged: true`, `pid: host` and `ipc: host` are rejected whatever the labels say, and the repository's Docker daemon answers them with `403`.

## Related

- [Services](/en/docs/services)
- [GPUs](/en/docs/gpu)
- [AI agent safety](/en/docs/ai-agents-safety)
