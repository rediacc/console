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
proofs:
  - id: import-check-verdicts
    ref: packages/cli/src/services/import-check/types.ts#Verdict
    hash: '73d9fb475f19'
  - id: import-check-judge
    ref: packages/cli/src/services/import-check/report.ts#judge
    hash: 'cf48604014d0'
  - id: import-check-script
    ref: packages/cli/src/services/import-check/collect-script.ts#COLLECT_SCRIPT
    hash: 'f40bfa07319e'
---

# Migration Guide

An existing project, whether on a traditional server or a development machine, moves into an encrypted repository in six steps: create the repository, upload the files, fix ownership, add a Rediaccfile, adapt the compose file, and start the services. Prerequisites are an installed [rdc CLI](/en/docs/installation) and a machine that has been through [Machine Setup](/en/docs/setup).

A repository holds the app and its data. The operating system of the source server is not moved.

## Check the app first

<!-- proof: import-check-verdicts, import-check-judge, import-check-script -->

`rdc repo import-check` checks an app where it runs today and prepares its move. It only reads: it changes nothing on the source, installs nothing there and runs none of the steps it prints.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

The source is a Linux machine that accepts the SSH key of the config. It needs no `rdc machine setup`. Without `-m` the command checks the computer it runs on, and `--path <dir>` checks a source tree.

The report starts with one line for each app and its verdict:

| Verdict | Meaning |
|---------|---------|
| ready | A repository accepts the compose file as it is |
| needs changes | A repository accepts it after the listed changes |
| needs a container first | The app runs outside a container, or its source has no Dockerfile |
| cannot be moved as it is | A repository refuses a setting the app uses, or the app runs on Windows only |
| unknown | Something could not be read, and the report says what |

An app that is ready or needs changes also gets a repository size, a draft Rediaccfile, and the commands of the move in order. The report names secrets and never shows their values. It ends with what was not checked. With `-o json` an AI agent reads the same report.

A database must not be copied file by file while it writes. The steps stop the app for the copy and start it again afterwards.

A Windows machine cannot be inspected. The command says so and prints a checklist instead. With `--path` it reads the .NET projects of a source tree and tells which of them can run on Linux.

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

Use `renet compose --`, the command of the Rediacc agent on the machine, never `docker compose` or `sudo docker`. The wrapper adds the host networking, per-service addresses and service discovery that repositories rely on, and a bare `docker compose` is rejected during validation. `sudo` also drops `DOCKER_HOST`, which sends containers to the system daemon. Lifecycle details are in [Services](/en/docs/services).

## 5. Adapt the compose file

Remove `ports:` mappings and `network_mode`, and connect services by name. The details and a before-and-after example are in [Migrating Compose Files](/en/docs/migration-compose).

## 6. Start the services

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` mounts the repository, starts its Docker daemon and runs `up()` from the Rediaccfiles. To start services automatically after a server reboot, run `rdc repo admin autostart enable my-project`, which stores a key on the server so anyone with root can mount the repository. See [Autostart on boot](/en/docs/services-autostart).

## Databases and dependencies

For projects with a database, such as WordPress with MariaDB or an API with Redis, upload the files, run `repo up` so the containers create their data directories, then run the ownership fix. A database that already holds data is stopped on the source before its files are copied, or moved with its own dump tool. Skip `node_modules` on upload and install dependencies in `up()`.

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
