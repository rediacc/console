---
title: "Datastores"
description: "Size, grow and choose a backend for the storage pool that holds encrypted repositories."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: en
---

# Datastores

A datastore is the storage pool on a machine that holds repository images. `rdc machine setup` creates a local datastore by default: a file-backed BTRFS filesystem on the server's own disk. That backend suits nearly every single-machine deployment and needs nothing beyond the server.

## Size the datastore

`--datastore-size` on `rdc machine setup` takes a percentage of the available disk (`95%`, the default) or an absolute size such as `50G` or `1T`. Repositories are sized separately at `repo create` time and can grow while running, so over-provisioning is unnecessary.

Check free space on a machine:

```bash
rdc machine status server-1 --system
```

## Grow a datastore

Resize online, naming the datastore that `rdc datastore list` prints:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Repository volumes inside the datastore are grown separately with `rdc repo expand` (running) or `rdc repo resize` (stopped).

## Use Ceph for shared storage

For shared or scale-out storage, create the datastore on an external Ceph cluster instead. The datastore lives on an RBD image with BTRFS on top, and forks use RBD copy-on-write clones instead of BTRFS reflinks.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Option | Description |
|--------|-------------|
| `--backend <type>` | `local` (file-backed, stays on the machine) or `rbd` (Ceph, movable between machines) |
| `--pool <name>` | Ceph pool, `rbd` by default |
| `--image <name>` | RBD image name, the datastore name by default |
| `--cluster <name>` | Bind the datastore to a Kubernetes cluster; it then holds Kubernetes repositories only |

The config stores only the pool and image names. Ceph keyrings stay on the machines.

## Create a repository on a named datastore

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## Move or retire a datastore

| Task | Command |
|------|---------|
| Show state | `rdc datastore status <datastore>` |
| Attach to another machine | `rdc datastore attach <datastore> --to <machine>` |
| Detach from its machine | `rdc datastore detach <datastore>` |
| Fork a datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Delete | `rdc datastore delete <datastore>` |

## Related

- [Machine Setup](/en/docs/setup) for the three-command start
- [Architecture](/en/docs/architecture) for how the two backends compare
- [Kubernetes](/en/docs/kubernetes) for clusters and persistent volumes
- [Repositories](/en/docs/repositories) for creating and resizing repositories
