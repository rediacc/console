---
title: "Kubernetes"
description: "Run Kubernetes with the same repository model as Docker: a repository is a namespace, and a running cluster can be forked or moved with its data."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: en
---

# Kubernetes

Kubernetes clusters follow the same model as Docker repositories. A cluster is a named set of machines, a repository is a namespace inside it, and forks copy data instantly. A running cluster, including its data, can be forked, or moved to another machine on the same Ceph storage with a short cutover. The workloads restart on the destination, so this is a measured cutover and not zero downtime. Moving to a cluster on another Ceph storage is experimental: the command supports it, but it has not been proven end to end.

The cluster runs [k3s](https://k3s.io/), installed and managed by Rediacc.

## Concepts

| Concept | Docker repository | Kubernetes repository |
|---|---|---|
| Runtime home | Isolated Docker daemon | Namespace in a cluster |
| Environment variable | `DOCKER_HOST` | `KUBECONFIG` |
| Deploy wrapper | `renet compose` | `renet kube` |
| Fork | Copy of the repository | Copy of the namespace and its volumes |
| Whole-place copy | Not applicable | `rdc cluster fork`, `rdc cluster migrate` |

Cluster nodes are registered as ordinary machines named `<cluster>-<pool>-<n>`. Status, terminal and backup commands work on them unchanged.

## Create a repository in a cluster

The repository's home decides its runtime. There is no type flag.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

Most repository commands accept a Kubernetes repository and resolve its placement themselves: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` and the others. To use `kubectl` directly:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Support both runtimes in a Rediaccfile

Moving a repository between Docker and Kubernetes relies on a convention, not on manifest conversion. A repository that provides both paths under `up()` and `down()` moves freely in both directions. `KUBECONFIG` is set on a cluster target and `DOCKER_HOST` on a machine target.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

A repository without the destination's runtime is refused after the data transfer, with a message naming the missing path. Nothing is corrupted.

## Fork a repository

```bash
rdc repo fork shop --tag joseph
```

This creates namespace `shop-joseph` in the same cluster, copies every volume and deploys the workloads. The fork URL is live at once under the parent's wildcard certificate. Forks always copy data and take seconds, whatever the data size. See [Networking](/en/docs/networking) for URLs.

## Fork or move a whole cluster

Whole-cluster operations act on the entire place with all its repositories:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

The copy is crash-consistent, the same as a power cycle. By default a cluster fork keeps writes in a temporary overlay (`--writes local`). Pass `--writes ceph` for a durable clone. The destination of a fork must be a different cluster, since two clusters cannot share one host.

## Related

- [Kubernetes clusters](/en/docs/kubernetes-clusters): declare, provision, scale and snapshot
- [Kubernetes platform](/en/docs/kubernetes-platform): storage, distribution, registry and URLs
- [Networking](/en/docs/networking)
- [Architecture](/en/docs/architecture)
