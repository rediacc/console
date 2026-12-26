---
title: Limits & Quotas
description: >-
  Reference for the limits, maximums, and quotas that apply to Rediacc
  repositories, services, networking, and storage.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: en
---

# Limits & Quotas

This page collects the limits that shape a deployment. Three are hard and do not move with hardware: 61 services per repository, a Linux 6.1 kernel minimum and the Let's Encrypt cap on certificates per domain. Everything else is soft and grows with the machine. Plan-dependent numbers (repository size, users, repositories, hosted backup storage) are on the [pricing page](/en/pricing).

## Services per repository

A repository runs up to **61 services** at once. Each service gets its own private IP address, and the address block of a repository holds 61 slots. Reaching the cap usually signals an architecture problem: move sidecars and monitoring agents into a separate repository, or reduce the number of independent processes.

## Repositories and forks

There is no hard cap on repositories per machine. Disk, RAM and CPU decide:

| Resource | Effect |
|---|---|
| Disk | Each repository is encrypted and stored in the datastore pool, and all repositories must fit in it |
| RAM | Each running repository starts its own Docker daemon and containers |
| CPU | Parallel start, backup and fork operations add temporary load |

Machines with 32 GB of RAM and 500 GB of storage commonly run 100 or more repositories. Forks have no limit either. A fork shares unchanged data with its source, has its own addresses and Docker daemon, and uses disk only for data written after creation.

## Datastore and repository size

The datastore is a fixed-size pool created at machine setup. It never grows by itself.

- The recommended minimum is 50 GB, and the maximum is the disk.
- [Grow the pool](/en/docs/setup-datastore#grow-a-datastore) by hand. The one from machine setup grows while it is in use, an additional local one offline.
- The pool needs **Linux kernel 6.1 or later**.

Each repository has a maximum size set at creation, 10 GB by default. Change it by hand with `rdc repo resize`, or set an [automatic size policy](/en/docs/repositories-storage#automatic-size-policy) so the machine grows it online up to an explicit ceiling. Only repositories grow automatically, never the pool. A repository occupies only what was written, and [`repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim) returns freed space to the pool. Quotas can add up to more than the pool, so watch the [storage health report](/en/docs/monitoring#storage-health).

## CLI

| Limit | Value |
|---|---|
| Concurrent `rdc` commands per machine | Unlimited; each opens its own SSH connection |
| Parallel repository starts (`repo up --all`) | 3 by default, set with `--concurrency` |
| `rdc` session length | No timeout |

## Related

- [Ports, routes and certificates](/en/docs/limits-networking)
- [Backup limits and quota](/en/docs/limits-backups)
- [Supported systems and checkpoint limits](/en/docs/limits-platform)
- [Requirements](/en/docs/requirements)
