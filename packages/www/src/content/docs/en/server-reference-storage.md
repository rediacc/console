---
title: "Server Reference: Storage"
description: "Datastore backends on a server: local BTRFS or Ceph RBD, how forks work on each, and renet kube for cluster nodes."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: en
---

# Server Reference: Storage

A datastore holds a machine's repositories. It is either local, a BTRFS filesystem on the machine's disk and the default, or backed by an external Ceph cluster through an RBD image. The backend is chosen when the datastore is initialized. Repository commands behave the same on both. For the commands overview, see [Server Reference: commands](/en/docs/server-reference-commands).

## Initialize a datastore

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## How forks differ

- **Local:** a fork is a BTRFS reflink of the repository image.
- **Ceph:** a fork is an RBD snapshot, protected and cloned. Create one at the datastore level with `renet datastore fork --parent {image} --tag {tag}`.

Both are copy-on-write and constant-time regardless of data size. See [Architecture](/en/docs/architecture) for the model.

On the Ceph backend there is no per-image encryption layer, so node memory follows the Ceph daemon tuning. A second client can map the same image read-only with a local copy-on-write overlay, which suits read-mostly scale-out.

## Ceph packages on openSUSE Leap

On openSUSE Leap 16.0, `renet ceph install` installs a pinned `ceph-common` and `cephadm` build from the upstream OBS repository. OBS keeps only its latest build, so the pinned one disappears when OBS rebuilds. To install from a copy, put one URL on the first line of `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

The mirror must serve the OBS repository unmodified, because signature checks stay on. A re-signed repository is refused. The `REDIACC_CEPH_ZYPPER_MIRROR` environment variable overrides the file, and an invalid value is ignored with a log line.

## Cluster nodes

On a cluster node, `renet kube` is the counterpart of `renet compose`. It sets `KUBECONFIG` and applies manifests or Helm charts from a Rediaccfile's `up()`:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

The user workflow is in [Kubernetes](/en/docs/kubernetes), driven by `rdc cluster` and the repository commands.

## Related

- [Server Reference](/en/docs/server-reference)
- [Kubernetes platform](/en/docs/kubernetes-platform)
- [Machine Setup](/en/docs/setup)
