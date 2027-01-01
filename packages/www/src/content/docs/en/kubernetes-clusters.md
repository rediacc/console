---
title: "Kubernetes Clusters"
description: "Declare, provision, scale, snapshot and remove clusters with rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: en
---

# Kubernetes Clusters

A cluster is a named set of node pools on a private network. It is declared in the config first and provisioned afterwards. This page covers the lifecycle commands. For the model and forks, see [Kubernetes](/en/docs/kubernetes).

## Create a cluster

1. Declare the cluster and its pools. Nothing is provisioned yet:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   A pool spec is `name:role:count[:size]`. Roles are `ceph`, `k8s-server`, `k8s-agent` and `hyperconverged`. A cluster has one control server: of several declared ones, only the first is installed. Hyperconverged nodes run storage and Kubernetes together and are an explicit opt-in, since the two compete for memory.

2. Provision the machines, set up the Rediacc agent on each and install the components, Ceph first:

   ```bash
   rdc cluster create prod
   ```

Cloud providers provision through OpenTofu, as `rdc machine provision` does. `--provider kvm` creates a local test cluster (see [Experimental VMs](/en/docs/experimental-vms)).

## Inspect and change a cluster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent` pools scale in place. Growing a pool this way works only with `--provider kvm` so far. At a cloud provider, create the machine first and add it with `rdc cluster join`. Growing a `ceph` pool is done with cephadm directly.

## Get a kubeconfig

```bash
rdc cluster kubeconfig prod
```

The kubeconfig is fetched over SSH on demand and cached locally with owner-only permissions. It is never stored in the config file.

## Snapshot a cluster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

The snapshot covers every Ceph-backed datastore at one instant and stops nothing. It is crash-consistent: sync a specific write first if it must be included. Datastores on the local backend are listed as outside the snapshot.

## Related

- [Kubernetes](/en/docs/kubernetes)
- [Kubernetes platform](/en/docs/kubernetes-platform)
- [Machine Setup](/en/docs/setup)
