---
title: "Repositories"
description: "Create, mount, list, fork and delete encrypted repositories on remote machines."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: en
---

# Repositories

A repository is an encrypted, isolated unit on a remote machine, with its own key, which is kept in the customer's config. Once mounted, it provides an isolated filesystem for application data, a dedicated Docker daemon separate from the host's, and a private network range with its own address for each service.

## Create a repository

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` and `--size` (for example `5G` or `50G`) are required. The command generates the values of the repository, including:

- **Repository GUID**: identifies the repository on the machine.
- **Disk key**: the passphrase that opens the repository's disk and its backups. It is kept in the customer's config, in the field `credential`, and is not stored on the machine.

> **Store the disk key safely.** A lost disk key means the data cannot be recovered.

## Mount and unmount

Mounting is part of deploy: `rdc repo up` decrypts and mounts the repository, then runs its Rediaccfile. There is no separate mount command.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` is not accepted in this version. The app starts from its disk. See [Services](/en/docs/services) for starting and stopping.

## Check status and list

```bash
rdc repo status my-app
rdc repo list -m server-1
```

The list shows a `Type` column:

| Type | Meaning |
|---|---|
| `grand` | A top-level repository |
| `fork` | A fork of another repository |
| `unknown` | The CLI cannot classify the repository, usually a leftover of an interrupted operation |

Clean up unknown entries with [`rdc machine prune --prune-unknown`](/en/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

A fork is a new, independent repository with its own GUID and its own network range. It shares unchanged data with its parent, so it is ready in seconds whatever the size and takes extra disk only as it changes.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- A fork starts with the parent's disk key and data, including credentials stored in files. See [What Rediacc does not isolate](/en/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Secrets, GPU grants and privilege grants are not copied. A fork starts without them. See [Secrets](/en/docs/repositories-secrets).
- `--no-wait` returns once the containers have started. Follow progress with `rdc machine status <machine> --containers`.

To freeze, name and merge forks like git commits, see [Git-like branching](/en/docs/repo-branching).

## Fix ownership

Files uploaded from a workstation keep the local user's ownership. Hand them to the universal `rediacc` user:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` sets a different owner. `--root-owned` hands root-owned files to that owner, with `--dry-run` to preview and `--undo` to revert. The [Migration guide](/en/docs/migration) shows when to use it.

## Validate and apply a template

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` checks filesystem integrity. `template list` shows available templates.

## Delete

```bash
rdc repo delete my-app
```

An app is stopped, and its machine keeps the disk for at least 7 days. Until then it can be brought back with its data, its secrets and its cloud backups:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

A fork is deleted at once, and its data cannot be brought back. A person can delete an app at once as well, with `--now` at a terminal. An AI agent cannot.

Add `--dry-run` to preview. With `--now`, add `--purge-backups` to have its cloud backups deleted after the [delay for deletions](/en/docs/backup-restore-retention#delayed-destruction), 7 days by default, instead of letting them expire.

## Related

- [Storage and sizing](/en/docs/repositories-storage): resize, trim and automatic growth
- [Resource limits](/en/docs/repositories-limits): memory, CPU, I/O and RAM volume
- [Secrets](/en/docs/repositories-secrets): deploy-time credentials
- [Move a repository](/en/docs/repositories-migrate): how a move runs, and cleanup
- [Services](/en/docs/services)
