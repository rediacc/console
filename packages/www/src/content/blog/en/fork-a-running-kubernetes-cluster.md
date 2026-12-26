---
title: "Fork a Running Kubernetes Cluster, Data Included"
description: "Copy a whole running Kubernetes cluster with its data for a rehearsal, or move it to another machine with a short cutover. Measured numbers inside."
author: Rediacc
publishedDate: 2026-07-07
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: en
audience: "Platform teams that run stateful apps on Kubernetes and need realistic test copies or a way to move clusters"
readerProblem: "Testing an upgrade or moving a cluster means rebuilding it from backups, which takes hours and still misses the live data."
benefit: "A full copy of the running cluster, data included, in about 85 seconds on one node, while the original keeps serving."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
---

> Updated 2026-12-13: numbers re-measured on the current architecture.

> **TL;DR.** Platform teams that run stateful apps on Kubernetes rarely get a realistic copy of production to test on, and moving a cluster usually means a long stop and restore. Rediacc forks a whole running cluster, data included, in about 85 seconds on a single node, and in our test lab the original answered 4941 of 4943 health checks (99.96%) while it was copied.

## The problem

A Kubernetes upgrade, a storage change or a risky deploy deserves a rehearsal on the real thing. In practice the rehearsal runs on a staging cluster that has drifted: different data, different volumes, last quarter's config. Building a faithful copy from backups takes hours, and the copy is stale by the time it is up.

Moving a cluster to another machine has the same shape. The usual route is to back up, stop, restore elsewhere and hope nothing was left behind.

## What changes

- **A rehearsal on the real cluster.** One command makes a separate cluster with the same apps, settings and volume data, and the original keeps running.
- **A move with a short, measured cutover.** Workloads stop briefly and restart on the destination, with their data.
- **The same model as a single app.** A Kubernetes app is a namespace inside the cluster and forks like any repository. The cluster holds the namespaces; each namespace is a repository.

In one sentence: Rediacc holds the cluster's node disks and every persistent volume as one set it can copy or move. The [Kubernetes docs](/en/docs/kubernetes) cover the model.

## What it looks like

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine on the same Ceph storage
rdc cluster migrate prod --to server-2
```

This is not a new Kubernetes. Rediacc runs k3s for the team, or connects to an existing cluster with its own kubeconfig, and the manifests stay unchanged. It runs on the team's own KVM hosts or on clouds such as Linode with private VLANs, and node pools keep storage-heavy and compute-heavy nodes apart so each side scales on its own.

## Proof

Measured end to end in our KVM test lab:

| Operation | Result | Measured |
|---|---|---|
| Whole cluster fork, single node | A separate cluster with its own identity; the original keeps serving | ~85 s |
| Whole cluster fork, several nodes | Same, across nodes | 125 to 161 s |
| Health checks on the original during the fork | Answered | 4941 of 4943 (99.96%) |
| Cluster move to another machine on the same Ceph storage | Downtime as the orchestrator counts it | 21.6 s |
| Same move, counted start to finish | Includes releasing the volumes on the source | 53 to 56 s |

The longer move figure is the one to plan with.

Backup tools such as Velero and Kasten K10 back up a cluster and restore it into another one. Cluster API's `clusterctl move` relocates the cluster's definition, not its data. Ceph RBD mirroring copies volumes to a second cluster for disaster recovery, not a move of the cluster. A cluster fork keeps the original running and brings its data along.

## Limits

- **A move has downtime.** Workloads restart on the destination during the cutover. It is not live migration, and the downtime above is real.
- **Copies are crash-consistent.** A fork or move holds the same state as after a power cut. Databases recover the way they do after a power cut, so an app that needs a clean shutdown should be stopped first or flush its writes.
- **Lab numbers are lab numbers.** Other hardware and cluster sizes will change them. Measure on the team's own gear before promising a window to anyone.
- **A move stays on one Ceph storage.** The 21.6 s figure is for a move between machines that share it. Moving to a cluster on another Ceph storage is experimental.

## Next step

The full walkthrough is in the [Kubernetes docs](/en/docs/kubernetes). Teams already running Rediacc can update the CLI and start with a namespace fork.
