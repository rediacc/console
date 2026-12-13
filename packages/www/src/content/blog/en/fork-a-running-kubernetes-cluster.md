---
title: "Fork a Running Kubernetes Cluster, Data Included"
description: "Rediacc now forks or moves a whole running Kubernetes cluster, data included, to another machine or datacenter with a short cutover. The measured numbers are inside."
author: Rediacc
publishedDate: 2026-07-07
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: en
---

> Updated 2026-12-13: numbers re-measured on the current architecture.

> **TL;DR.** Rediacc can now fork or move a whole running Kubernetes cluster, data included, to another machine or datacenter. In our KVM test lab, a cluster fork took about 85 seconds on a single node and 125 to 161 seconds across several nodes, and the parent kept serving: 4941 of 4943 health samples answered (99.96%). A same-Ceph migrate had a cutover of 21.6 seconds, or 53 to 56 seconds counted end to end. This is not zero downtime, and we will not call it that. It is a short, measured cutover. Nobody else ships this at all.

## The one-file story, so far

Rediacc has always had one core trick. Your whole system lives in one file: apps, databases, and settings together. Copy the file and you have a second system. Move the file and the system moves with it.

Until now, that story ended at one machine. A repository was a Docker deployment on a single host. Vertical portability, if you like.

## What shipped

Today the same story works one level up. A cluster is now a thing Rediacc can hold as a set of files: the node images plus every persistent volume. That means the whole running cluster can be forked or moved, the same way a single repository always could.

The mental model does not change. A Kubernetes app is just a namespace inside the cluster. You fork it like any repo. The cluster is the container; the namespace is the repo.

## The flagship: fork or move the whole cluster

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine or datacenter
rdc cluster migrate prod --to spare
```

The honest numbers, measured end to end in the KVM test lab:

| Operation | What it does | Measured |
|---|---|---|
| Ceph group snapshot | Copy-on-write snapshot of the cluster's volumes, parent keeps serving | 1.2 to 8.7 s |
| Datastore fork | Copy-on-write clone of a datastore | 0.3 to 10.5 s |
| Whole cluster fork | Group snapshot, fresh identity for the fork, parent untouched | ~85 s single node, 125 to 161 s multinode |
| Same-Ceph cluster migrate | Fenced remap with zero bytes copied, then restart on the destination | 21.6 s cutover, 53 to 56 s end to end |

Fork leaves the parent running and untouched. Migrate pre-copies while the cluster keeps serving, then stops, sends the final delta, and restarts on the destination. On the same Ceph, the cutover measured 21.6 seconds as the orchestrator counts it, and 53 to 56 seconds when the node-side volume unwind is counted inside the window. The longer figure is the honest one to plan with.

## Why nobody else ships this

We checked before making the claim.

- Velero and Kasten K10 back up a cluster and restore it somewhere else. That is stop and restore. Good tools, different job.
- Cluster API's `clusterctl move` relocates the cluster's definition. The shape moves. The data does not.
- Ceph RBD mirroring replicates volumes to a second cluster, asynchronously. It is disaster recovery for the data, not a move of the cluster.

None of them fork a running cluster with its data. That is the gap this release fills.

## Keep your Kubernetes

This is not a new Kubernetes. Rediacc runs k3s for you, or connects to a cluster you already have with your own kubeconfig. Volumes ride on ceph-csi RBD. Your manifests stay yours.

Provisioning is provider-agnostic. Run it on your own KVM hosts, or on clouds like Linode with private VLANs. Node pools separate the disk-heavy Ceph nodes from the cpu-heavy Kubernetes nodes, so each side scales on its own terms.

## The constraints, stated plainly

Three things we want on the record.

Workloads restart on the destination during a migrate cutover. This is not live migration and we do not sell it as one.

The default consistency is crash-consistent: the same semantics as a power cycle. Application-consistent copies are available when the workload's filesystems are frozen during the copy.

The numbers above come from our KVM test lab. Other hardware and cluster sizes will change them. The shape of the story holds because the copies are copy-on-write, but each team should measure on its own gear before promising anything.

## Try it

The full walkthrough, including the object model and the storage layout, lives in the [Kubernetes docs](/en/docs/kubernetes). Teams already running Rediacc can update the CLI and start with a namespace fork. It is the same mentality all the way up.
