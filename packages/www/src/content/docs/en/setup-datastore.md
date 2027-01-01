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

A datastore is the storage pool on a machine that holds its encrypted repositories. `rdc machine setup` creates a local datastore by default, on the server's own disk. That backend suits nearly every single-machine deployment and needs nothing beyond the server.

## Size the datastore

`--datastore-size` on `rdc machine setup` takes a percentage of the available disk (`95%`, the default) or an absolute size such as `50G` or `1T`. Repositories are sized separately at `repo create` time and can grow while running, so over-provisioning is unnecessary.

Check free space on a machine:

```bash
rdc machine status server-1 --system
```

## Grow a datastore

An additional local datastore, one that `rdc datastore list` prints, is resized offline. Stop its repositories, detach it, resize it and attach it again:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

If a resize is interrupted, run the same command again. It finishes what was left.

A datastore on Ceph only grows, and it grows while it is attached. Run this on the machine that holds it:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

The datastore that `rdc machine setup` creates is not in that list. Expand it while it is in use, on the machine itself:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Repository volumes inside the datastore are grown separately with `rdc repo expand` (running) or `rdc repo resize` (stopped).

## Use Ceph for shared storage

For shared or scale-out storage, create the datastore on an external Ceph cluster instead. The datastore lives on a Ceph block image (RBD), can move between machines, and forks on it are just as fast as on a local datastore.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Option | Description |
|--------|-------------|
| `--backend <type>` | `local` (on the machine's own disk, stays on the machine) or `rbd` (Ceph, movable between machines) |
| `--pool <name>` | Ceph pool, `rbd` by default |
| `--image <name>` | RBD image name, the datastore name by default |
| `--cluster <name>` | Bind the datastore to a Kubernetes cluster; it then holds Kubernetes repositories only |

The config stores only the pool and image names. Ceph keyrings stay on the machines.

## Create a repository on a named datastore

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Move or retire a datastore

| Task | Command |
|------|---------|
| Show state | `rdc datastore status <datastore>` |
| Attach to another machine | `rdc datastore attach <datastore> --to <machine>` |
| Take over from a machine that is gone | `rdc datastore attach <datastore> --to <machine> --force` |
| Detach from its machine | `rdc datastore detach <datastore>` |
| Fork a datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Delete | `rdc datastore delete <datastore>` |

A datastore on Ceph belongs to one machine at a time. `--force` shuts the old machine out, and when it returns it leaves the datastore alone. That needs a current version on every machine that uses the datastore: update each one with `rdc machine setup <machine>` and restart it once. An older version does not know whose the datastore is and can mount it a second time, which destroys the data. It also uses one Ceph connection for all its datastores, so shutting it out of one stops the others too.

When no machine is written down as the owner, an older version may have used the datastore last, and `--force` alone is refused. Add `--old-machine-is-gone` only when that machine stays off or never starts its old version again. A fork cannot be taken over from a machine that is gone: make a new fork of its parent.

The Ceph key of each machine needs the caps `mon 'profile rbd'` and `osd 'profile rbd pool=<pool>'`. With a narrower key a datastore stays detached after a restart, and `--force` is refused.

## Related

- [Machine Setup](/en/docs/setup) for the three-command start
- [Architecture](/en/docs/architecture) for how the two backends compare
- [Kubernetes](/en/docs/kubernetes) for clusters and persistent volumes
- [Repositories](/en/docs/repositories) for creating and resizing repositories
