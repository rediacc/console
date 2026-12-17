---
title: "Migration Guide"
description: "Move an existing project, with its files, Docker services and databases, into an encrypted Rediacc repository."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: en
---

# Migration Guide

An existing project, whether on a traditional server or a development machine, moves into an encrypted repository in six steps: create the repository, upload the files, fix ownership, add a Rediaccfile, adapt the compose file, and start the services. Prerequisites are an installed [rdc CLI](/en/docs/installation) and a machine that has been through [Machine Setup](/en/docs/setup).

## 1. Create a repository

Size it for the project plus Docker images and container data.

```bash
rdc repo create my-project -m server-1 --size 20G
```

A stopped repository can be enlarged with `rdc repo resize`, and a running one with `rdc repo expand`.

## 2. Upload the files

Mount the repository without starting services, preview the transfer, then upload.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Later syncs that must match the local directory exactly add `--mirror`, which deletes remote files that do not exist locally. Run it with `--dry-run` first. More options are in [Tools](/en/docs/tools).

## 3. Fix file ownership

Uploaded files carry the local user's ownership. Repository files have one common owner, so VS Code, terminals and tools all have the same access. This command applies it:

```bash
rdc repo admin ownership my-project
```

When Docker containers exist, the command detects their writable data directories and skips them, because services such as MariaDB or Nextcloud own their files under their own users.

- Run it after the upload.
- Run it again after the first `repo up` when data directories should be excluded. Before containers have run, nothing is excluded, and containers recreate their data on first start.
- `--uid <uid>` selects a different owner for legacy files. Keep the default for new repositories.

## 4. Add a Rediaccfile

The `Rediaccfile` in the project root defines how services start and stop.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Use `renet compose --`, never `docker compose` or `sudo docker`. The wrapper adds the host networking, per-service addresses and service discovery that repositories rely on, and a bare `docker compose` is rejected during validation. `sudo` also drops `DOCKER_HOST`, which sends containers to the system daemon. Lifecycle details are in [Services](/en/docs/services).

## 5. Adapt the compose file

Remove `ports:` mappings and `network_mode`, and connect services by name. The details and a before-and-after example are in [Migrating Compose Files](/en/docs/migration-compose).

## 6. Start the services

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` mounts the repository, starts its Docker daemon and runs `up()` from the Rediaccfiles. To start services automatically after a server reboot, run `rdc repo admin autostart enable my-project`, which stores a key on the server so anyone with root can mount the repository. See [Services](/en/docs/services-autostart).

## Databases and dependencies

For projects with a database, such as WordPress with MariaDB or an API with Redis, upload the files, run `repo up` so the containers create their data directories, then run the ownership fix. Skip `node_modules` on upload and install dependencies in `up()`.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Permission denied after upload | Run `rdc repo admin ownership my-project` |
| A container stopped working after the ownership fix | Stop with `rdc repo down`, delete that container's data directory and run `rdc repo up`; the container recreates it |
| A container does not start | Read `rdc repo logs my-project -c <container>` and confirm the service started through `renet compose` |

## Related

- [Migrating Compose Files](/en/docs/migration-compose)
- [Services](/en/docs/services)
- [Rules of Rediacc](/en/docs/rules-of-rediacc)
- [Backup & Restore](/en/docs/backup-restore)
