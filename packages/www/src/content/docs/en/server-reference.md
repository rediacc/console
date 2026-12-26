---
title: "Server Reference"
description: "Where repository files are, which background services keep repositories running, and everyday tasks on a Rediacc server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: en
---

# Server Reference

This page covers what a Rediacc server offers when a task needs more than the everyday `rdc` commands: where repository files are, what keeps repositories running and how to do common tasks. Most work is done from a workstation with `rdc`. For the overall design, see [Architecture](/en/docs/architecture), and for the two parts of Rediacc, [The CLI and the server agent](/en/docs/cli-and-server-agent).

## Directory layout

The datastore holds every repository on the machine, at `/mnt/rediacc` by default. A repository's files are readable only while it is mounted, and a shell opened with `rdc term connect my-app` starts inside it. Each service has its own directory:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker images, volumes and container data are stored inside the repository too, so they are encrypted with it and travel with it in backups and forks.

## Systemd services

The Rediacc agent runs as background services on the machine and needs no attention in normal operation. They:

- Run one isolated Docker daemon per mounted repository.
- Keep the reverse proxy's routes in sync with running containers.
- Mount autostart repositories at boot and, every few minutes, restart any autostart repository that went down.

`rdc machine status server-1` shows them, and `rdc machine health server-1` reports a service that is not running. After an upgrade, `rdc machine restart-services server-1` moves them onto the new version. See [Autostart](/en/docs/services-autostart).

## Common tasks

### Run a command in a container

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Recreate services after a configuration change

Run `rdc repo up` again from the workstation:

```bash
rdc repo up my-app
```

Changed containers are recreated. Inside a repository shell, `renet compose -- up -d`, run from the directory containing `docker-compose.yml`, does the same for one service.

### Find which daemon runs a container

```bash
rdc machine status server-1
```

The report lists each repository with its containers. `rdc repo status my-app` narrows it to one repository.

### Create and start a repository

1. Create it. Repositories are encrypted by default:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Add `docker-compose.yml` and a `Rediaccfile` to the repository.
3. Start it:

   ```bash
   rdc repo up my-app
   ```

## Tips

- Run compose from the directory that holds `docker-compose.yml`.
- Never change a service's address slot in `.rediacc.json` after deployment.
- Run `rdc machine prune server-1 --dry-run` now and then to find leftover resources.
- Take a backup snapshot before risky changes (`rdc backup snapshot`).
- Losing a repository's password means losing its data.

## Related

- [Server Reference: commands](/en/docs/server-reference-commands)
- [Server Reference: storage](/en/docs/server-reference-storage)
- [Networking](/en/docs/networking)
- [Hub](/en/docs/hub)
