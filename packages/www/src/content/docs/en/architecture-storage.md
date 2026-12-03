---
title: Storage and Encryption
description: How repositories are encrypted with LUKS, the two datastore backends and Kubernetes repositories
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: en
---

# Storage and encryption

Repositories are LUKS-encrypted disk images held in a per-machine datastore. This page covers the encryption model, the two datastore backends and Kubernetes repositories. For the overall design, see [Architecture](/en/docs/architecture).

## LUKS encryption

Repositories are stored on the server's datastore (default `/mnt/rediacc`). Each repository:

1. Has a randomly generated encryption passphrase, called the credential.
2. Is one image file, `{datastore}/repos/{guid}.img`.
3. Is opened with `cryptsetup` when accessed.

The credential is stored in the CLI config and **never** on the server, so without it the data cannot be read. With autostart enabled, a secondary keyfile stays on the server so the repository mounts on boot.

## Storage backends

The backend is chosen once, at `datastore init` time.

| Backend | Where the bytes live | How a fork works |
|---|---|---|
| **Local** (default) | A loop-backed BTRFS filesystem on the machine's disk, with LUKS images inside | One `cp --reflink=always` |
| **Ceph RBD** | An RBD image from an external Ceph cluster with plain BTRFS on top | RBD snapshot, protect and clone |

Both backends present the same repository model, so `repo` commands, backups and forks behave identically. With Ceph, LUKS is not used at the datastore layer and per-tenant isolation comes from RADOS namespaces. See [Machine Setup](/en/docs/setup) to initialize each backend and [Server Reference](/en/docs/server-reference) for the datastore commands.

## Kubernetes repositories

A machine can also host **clusters**. The cluster is the container, and a Kubernetes repo is a namespace inside it.

- Each node's cluster state lives in a copy-on-write image file, so a cluster forks and migrates as a set of images.
- A Kubernetes repo is the namespace `<repo>` plus its volumes. Persistent volumes are separate copy-on-write units, which keeps per-repo forks independent.
- `KUBECONFIG` is injected the way `DOCKER_HOST` is for Docker repositories.

`rdc cluster fork` clones a whole cluster, including its data, and `rdc cluster migrate` moves it to another machine or datacenter with a short cutover. See [Kubernetes](/en/docs/kubernetes) for the model, commands and measured cutover times.

## Related

- [Architecture](/en/docs/architecture)
- [Machine Setup](/en/docs/setup)
- [Kubernetes](/en/docs/kubernetes)
