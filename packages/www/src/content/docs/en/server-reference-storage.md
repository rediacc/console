---
title: "Server Reference: Storage"
description: "Datastore backends on a server: local disk or Ceph, what forks cost on each, and the deploy command for cluster nodes."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: en
---

# Server Reference: Storage

A datastore holds a machine's repositories. It is either local, on the machine's own disk and the default, or backed by an external Ceph cluster. The backend is chosen when the datastore is created. Repository commands behave the same on both. For the commands overview, see [Server Reference: commands](/en/docs/server-reference-commands).

## Initialize a datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Options and the move and retire commands are in [Machine Setup: datastore](/en/docs/setup-datastore).

## How forks differ

- **Local:** each repository forks on its own with `rdc repo fork`.
- **Ceph:** repositories fork the same way, and a whole datastore can also be forked at once with `rdc datastore fork {datastore} --tag {tag}`.

On both, a fork shares unchanged data with its source, so it is ready in seconds whatever the size and takes extra disk only as it changes. See [Architecture](/en/docs/architecture) for the model.

On both backends, every repository is encrypted with its own key. The Ceph volume under them is not encrypted a second time. Node memory on the Ceph backend follows the Ceph cluster's own tuning. A second machine can attach the same datastore read-only, which suits read-mostly scale-out.

## Ceph packages on openSUSE Leap

On openSUSE Leap 16.0, Rediacc installs a pinned `ceph-common` and `cephadm` build from the upstream OBS repository. OBS keeps only its latest build, so the pinned one disappears when OBS rebuilds. To install from a copy, put one URL on the first line of `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

The mirror must serve the OBS repository unmodified, because signature checks stay on. A re-signed repository is refused. The `REDIACC_CEPH_ZYPPER_MIRROR` environment variable overrides the file, and an invalid value is ignored with a log line.

## Cluster nodes

Nothing has to be typed on a cluster node. `rdc repo up` applies the files in the `manifests/` folder of the repository to its namespace. To use `kubectl`, run it on the workstation with the kubeconfig of the cluster:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

The user workflow is in [Kubernetes](/en/docs/kubernetes), driven by `rdc cluster` and the repository commands.

## Related

- [Server Reference](/en/docs/server-reference)
- [Kubernetes platform](/en/docs/kubernetes-platform)
- [Machine Setup](/en/docs/setup)
