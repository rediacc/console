---
title: Storage and Encryption
description: How repositories are encrypted at rest with a key that stays with the customer, the two datastore backends and Kubernetes repositories
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: en
---

# Storage and encryption

On both storage backends, each repository is encrypted at rest with its own key, and the key stays with the customer. Repositories live in a per-machine datastore. This page covers what the encryption protects, the two datastore backends and Kubernetes repositories. For the overall design, see [Architecture](/en/docs/architecture).

Repositories are stored on the server's datastore (default `/mnt/rediacc`). Each repository:

1. Has a randomly generated encryption passphrase, called the credential.
2. Is encrypted as a whole: application data, Docker images and volumes alike.
3. Is unlocked only while it is mounted, and only with its credential.

The credential is stored in the CLI config and **never** on the server, so without it the data cannot be read, not even by someone with root on the server or a copy of its disks. With autostart enabled, a secondary key stays on the server so the repository mounts on boot. See [Autostart](/en/docs/services-autostart).

## Storage backends

The backend is chosen once, when the datastore is created.

| Backend | Where the data lives | Forks |
|---|---|---|
| **Local** (default) | A datastore on the machine's own disk | Ready in seconds whatever the size, extra disk only as the fork changes |
| **Ceph RBD** | An image on an external Ceph cluster | The same, and a whole datastore can be forked at once with `rdc datastore fork` |

Both backends present the same repository model, so `repo` commands, backups and forks behave identically. With Ceph, tenants are isolated from each other inside the Ceph cluster. Every repository is encrypted with its own key on both backends. The Ceph volume under them is not encrypted a second time. See [Machine Setup](/en/docs/setup) to initialize each backend and [Server Reference](/en/docs/server-reference) for the datastore commands.

## Kubernetes repositories

A machine can also host **clusters**. The cluster is the container, and a Kubernetes repo is a namespace inside it.

- A cluster, including its state and data, forks and migrates as one unit.
- A Kubernetes repo is the namespace `<repo>` plus its volumes. Each repo's persistent volumes fork independently of the others.
- `KUBECONFIG` is injected the way `DOCKER_HOST` is for Docker repositories.

`rdc cluster fork` clones a whole cluster, including its data, and `rdc cluster migrate` moves it to another machine on the same Ceph storage with a short cutover. See [Kubernetes](/en/docs/kubernetes) for the model, commands and measured cutover times.

## Related

- [Architecture](/en/docs/architecture)
- [Machine Setup](/en/docs/setup)
- [Kubernetes](/en/docs/kubernetes)
