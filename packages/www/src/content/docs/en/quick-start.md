---
title: Quick Start
description: Install rdc, add a server, and run a containerized service in an encrypted repository.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: en
---

# Quick Start

Rediacc runs encrypted, isolated container environments on servers the customer owns. A repository is one encrypted file on disk; when mounted, it becomes a folder with its own Docker daemon and app data. This page goes from a fresh workstation to a running service and a fork of it.

Two tools are involved. `rdc` is the CLI on the workstation. The Rediacc agent runs on the server and is installed by `rdc machine setup`, so nothing is installed on the server by hand.

## Install the CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` checks the toolchain and SSH key. Windows, package managers and Docker are covered in [Installation](/en/docs/installation); server requirements are in [Requirements](/en/docs/requirements).

## Give rdc an SSH key

The server must trust the workstation's public key.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Add and set up the server

With an account, run `rdc auth login` and then [`rdc vault enable`](/en/docs/config-storage-sync) before adding a server. The account portal then lists the servers and apps of this computer.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Setup scans the host keys, installs the Rediacc agent and creates the encrypted datastore. Options are in [Machine Setup](/en/docs/setup).

## Create and start a repository

1. Create a 2 GB repository. It is mounted and its Docker daemon starts:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. List the templates and apply one. A repository needs a `docker-compose.yml` and a `Rediaccfile` before anything can start:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Start the services, then check the state:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` mounts the repository when needed.

## Work inside the repository

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code and the terminal open inside the repository sandbox, where `docker ps` lists only this repository's containers. The tunnel forwards a container port to `localhost`. File transfer and more options are in [Tools](/en/docs/tools).

## Fork the repository

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

A fork is an isolated copy that shares unchanged data with the original, so it is ready in seconds however large the repository is. It is a safe place to test a migration or an upgrade. Deleting the fork leaves the original untouched.

## Back up and move

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snapshots go to the chunk store and need an account server and a licensed repository. `repo push` copies a repository to another machine. See [Backup & Restore](/en/docs/backup-restore) for schedules, retention and restores.

## Related

- [Repositories](/en/docs/repositories) for resize, fork and promote
- [Services](/en/docs/services) for the Rediaccfile
- [Networking](/en/docs/networking) for domains and TLS
- [Architecture](/en/docs/architecture) for the isolation model
- [Migration Guide](/en/docs/migration) to bring an existing project
- [Rules of Rediacc](/en/docs/rules-of-rediacc) before the first production deploy
- [Troubleshooting](/en/docs/troubleshooting)
