---
title: "Repositories"
description: "Create, mount, list, fork and delete LUKS-encrypted repositories on remote machines."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: en
---

# Repositories

A repository is a LUKS-encrypted disk image on a remote machine. Once mounted, it provides an isolated filesystem for application data, a dedicated Docker daemon separate from the host's, and a private range of loopback IPs for its services.

## Create a repository

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` and `--size` (for example `5G` or `50G`) are required. The command prints three generated values:

- **Repository GUID**: identifies the encrypted image on the machine.
- **Credential**: the passphrase that unlocks the image. It is kept in the local CLI config and is not stored on the machine.
- **Network ID**: selects the repository's loopback subnet.

> **Store the credential safely.** A lost credential means the data cannot be recovered.

## Mount and unmount

Mounting is part of deploy: `rdc repo up` decrypts and mounts the repository, then runs its Rediaccfile. There is no separate mount command.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` creates a CRIU checkpoint of containers labelled `rediacc.checkpoint=true` before unmounting. See [Services](/en/docs/services) for starting and stopping.

## Check status and list

```bash
rdc repo status my-app
rdc repo list -m server-1
```

The list shows a `Type` column:

| Type | Meaning |
|---|---|
| `grand` | A top-level repository |
| `fork` | A copy-on-write fork of another repository |
| `unknown` | The CLI cannot classify the repository, usually a leftover of an interrupted operation |

Clean up unknown entries with [`rdc machine prune --prune-unknown`](/en/docs/pruning#phase-3---prune-unknown-surgical).

## Fork

A fork is a new repository with its own GUID and network ID that shares the parent's data through copy-on-write. Forking takes about the same time at any size.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- A fork shares the parent's credential and on-disk data, including credentials stored in files. See [What Rediacc does not isolate](/en/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Secrets, GPU grants and privilege grants are not copied. A fork starts without them. See [Secrets](/en/docs/repositories-secrets).
- `--no-wait` returns once the containers have started. Follow progress with `rdc machine status <machine> --containers`.

To freeze, name and merge forks like git commits, see [Git-like branching](/en/docs/repo-branching).

## Fix ownership

Files uploaded from a workstation arrive with the local UID. Set them to the universal user (UID 7111):

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` sets a different owner. `--root-owned` hands root-owned files to that owner, with `--dry-run` to preview and `--undo` to revert. The [Migration guide](/en/docs/migration) shows when to use it.

## Validate and apply a template

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` checks filesystem integrity. `template list` shows available templates.

## Delete

```bash
rdc repo delete my-app
```

Deleting destroys the encrypted image and cannot be undone. A fork's config entry is archived and can be restored with `rdc repo admin archive restore`. For a grand repository, `--archive-config` archives the entry too. Add `--dry-run` to preview, or `--purge-backups` to delete its cloud backups now instead of letting them expire.

## Related

- [Storage and sizing](/en/docs/repositories-storage): resize, trim and automatic growth
- [Resource limits](/en/docs/repositories-limits): memory, CPU, I/O and RAM volume
- [Secrets](/en/docs/repositories-secrets): deploy-time credentials
- [Move a repository](/en/docs/repositories-migrate): live migration and cleanup
- [Services](/en/docs/services)
