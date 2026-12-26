---
title: "Repository storage and sizing"
description: "Resize a repository, return freed space to the pool with trim, and let the machine grow and trim repositories automatically."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: en
---

# Repository storage and sizing

A repository's size is a maximum, not an allocation: the repository uses datastore space only for data actually written. Three tools manage it: resize for the maximum, trim to give freed blocks back to the pool, and a size policy that does both automatically.

## Resize

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` works while the repository is mounted and cannot shrink. `repo resize` needs the repository unmounted first (`rdc repo down my-app --unmount`).

## Reclaim space with trim

Deleting files inside a repository frees space for that repository only. `repo trim` returns those blocks to the shared datastore pool, online and without downtime.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- A repository under an active backup is skipped and reported, because the backup still references its blocks.
- A second trim straight after the first reports 0 bytes. That is expected.
- `--docker` never removes tagged images. `--docker-volumes` also removes unused volumes, which deletes data, and is available from the CLI only. `--docker` runs even during a backup.

For deeper cleanup of a repository's Docker storage, use `rdc repo prune` (a dry run until `--apply`).

## Automatic size policy

A policy enables online auto-grow and scheduled trims. The machine applies policies every few minutes.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Flag | Meaning | Default |
|---|---|---|
| `--auto-grow` | Grow online when the filesystem crosses the threshold | off |
| `--max-quota` | Ceiling for auto-grow. Required with `--auto-grow`: setting it is consent to over-provision the pool | none |
| `--grow-threshold` | Filesystem used percentage that triggers a grow | 85 |
| `--grow-step` | Growth per step: absolute (`10G`) or a percentage (`20%`) | 20% |
| `--grow-when-free-bytes` | Also grow when free space falls below this size | off |
| `--auto-trim` | Run scheduled trims | off |
| `--trim-interval` | Minimum hours between trims | 24 |

Guardrails:

- Auto-grow refuses when the pool's free space is below a reserve.
- Auto-grow waits between two grows of the same repository and never passes `--max-quota`.
- Nothing shrinks automatically. Reducing the maximum stays a manual `repo resize` with the repository unmounted.
- A per-repository setting overrides the machine-wide default, and a repeated `policy set` changes only the flags passed.

The same command sets [resource limits](/en/docs/repositories-limits).

## Related

- [Repositories](/en/docs/repositories)
- [Pruning](/en/docs/pruning)
- [Monitoring](/en/docs/monitoring)
