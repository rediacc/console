---
title: "Kubernetes Platform"
description: "Storage, supported distributions, image registry, service URLs and bundled third-party software for Rediacc clusters."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: en
---

# Kubernetes Platform

This page describes what a Rediacc cluster provides beneath the workloads: storage, the Kubernetes distribution, image pulls and service URLs. For commands, see [Kubernetes](/en/docs/kubernetes) and [Kubernetes clusters](/en/docs/kubernetes-clusters).

## Storage

Each repository's persistent volumes fork independently of the others, and a fork shares unchanged data with its source, so it is ready in seconds. Two backends exist:

- **Ceph.** Volumes are Ceph block images. Rediacc provisions the Ceph pool outside Kubernetes, and each cluster and each fork gets its own namespace for isolation. Ceph also backs plain Docker repositories.
- **Local.** Without Ceph, each volume lives in the machine's datastore.

See [Server Reference](/en/docs/server-reference-storage) for the datastore commands.

## Distribution

| Distribution | Status |
|---|---|
| k3s | Default, embedded and installed by Rediacc. Its bundled Traefik and load balancer are disabled in favor of the Rediacc proxy. |
| External | Bring a kubeconfig. Health checks and kubeconfig access work, and lifecycle commands report that they do not apply. |

Cluster fork and migrate refuse to run on a distribution that cannot embed its state, with a clear error.

## Image registry

An optional pull-through cache on the control nodes avoids upstream rate limits and denied pulls. It caches docker.io, ghcr.io and quay.io. A peer-to-peer mirror lets nodes share images already pulled, enabled with `rdc cluster create --embedded-registry`. The registry is a cache only, and forks and moves carry the images the cluster already holds.

## Service URLs

Kubernetes repository URLs put the namespace in the leftmost label and the cluster in the second:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

With a Cloudflare token, one wildcard certificate and one DNS record cover the cluster. Namespaces and forks inherit the parent's wildcard certificate and DNS record, so fork URLs are live at once. Without a token, each address gets [a certificate of its own](/en/docs/networking-tls). The router discovers services annotated with `rediacc.*` values, the Kubernetes counterpart of Docker labels. See [Networking](/en/docs/networking).

## Third-party software

Rediacc ships several third-party binaries, k3s among them. Print their versions, licenses and source URLs:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Related

- [Kubernetes](/en/docs/kubernetes)
- [Kubernetes clusters](/en/docs/kubernetes-clusters)
- [Architecture](/en/docs/architecture)
