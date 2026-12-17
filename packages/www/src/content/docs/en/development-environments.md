---
title: Development Environments That Spin Up in Seconds
description: Fork a production repository into an isolated, disposable development environment in seconds, with the same data and services.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: en
---

# Development environments that spin up in seconds

Staging environments drift from production through manual changes, mismatched versions and stale data. A [fork](/en/docs/repositories) avoids that: it is a copy of a repository that shares unchanged data with its source, so the environment starts in seconds from the real data and the real service definitions, and takes almost no extra disk until it diverges.

> This page describes a use case, not a customer case study.

## What a fork gives a developer

- **Production parity.** The fork has the parent's files, databases and compose definitions at the moment of forking.
- **Speed.** Forking takes about the same time for a 1 GB and a 100 GB repository. `--up` mounts and starts the services in the same step.
- **Isolation.** The fork has its own Docker daemon and its own private addresses. Work in it cannot touch the parent.
- **Low cost.** Shared blocks are stored once, so only changes take space.
- **Safe credentials.** [Repository secrets](/en/docs/repositories-secrets) are not copied to forks, so a development copy cannot act as the production principal against external services.

Credentials written to files inside the repository are copied with the data. See [What Rediacc does not isolate](/en/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Create and discard an environment

1. Fork the repository and start it:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Read the proxy routes in the output, or run `rdc machine status server-1 --containers`. Fork routes sit under the parent's subdomain, for example `api-fork-feature-x.my-app.server-1.example.com`.
3. Work in the fork. `rdc repo diff my-app:feature-x` shows which files changed.
4. Remove it when done:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

The same commands run from a script or a CI job, since `rdc` is a command-line tool. Add `--no-wait` to `--up` when the next step does not need the services ready.

## Keep a state worth keeping

A fork that proves useful can be frozen into a named commit and checked out again later. See [Git-like branching](/en/docs/repo-branching).

## Related

- [Repositories](/en/docs/repositories)
- [Git-like branching](/en/docs/repo-branching)
- [rdc repo diff](/en/docs/repo-diff)
- [Time-travel recovery](/en/docs/time-travel-recovery)
- [Risk-free upgrades](/en/docs/risk-free-upgrades)
