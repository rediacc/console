---
title: "Server Reference"
description: "Directory layout, systemd services and everyday workflows for working directly on a Rediacc server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: en
---

# Server Reference

This page describes what a Rediacc server looks like over SSH: where files live, which services run and how to do common tasks. Most work is done from a workstation with `rdc`. Direct server access is for debugging. For the architecture, see [Architecture](/en/docs/architecture), and for the difference between the two tools, [rdc vs renet](/en/docs/rdc-vs-renet).

## Directory layout

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` is the repository's network ID, shown by `renet list repositories`.

## Systemd services

Each repository has these units:

| Unit | Purpose |
|---|---|
| `rediacc-docker-{id}.service` and `.socket` | Isolated Docker daemon and its socket |
| `rediacc-loopback-{id}.service` | Loopback IP aliases |
| `rediacc-k3s-{id}.service` | Cluster node (cluster hosts only) |

Shared by all repositories:

| Unit | Purpose |
|---|---|
| `rediacc-router.service` | Route discovery |
| `rediacc-autostart.service` | Mounts repositories at boot |
| `rediacc-autostart-reconcile.timer` | Every few minutes, restarts autostart repositories that went down |

## Common tasks

All `renet` commands need root. `renet compose` and `renet docker` need `--` before the arguments passed through.

### Run a command in a container

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Recreate services after a configuration change

Run from the directory containing `docker-compose.yml`:

```bash
sudo renet compose -- up -d
```

Changed containers are recreated.

### Find which daemon runs a container

```bash
renet list containers
```

The same Docker socket is reachable directly with `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Create and start a repository

1. Create it. Repositories are encrypted by default:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Add `docker-compose.yml`, `Rediaccfile` and `.rediacc.json` to the mount.
3. Start it:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Tips

- Run compose from the directory that holds `docker-compose.yml`.
- Never change `.rediacc.json` slot assignments after deployment.
- Use the `/run/rediacc/...` socket paths, not legacy `/var/run/` ones.
- Run `renet prune --dry-run` now and then to find orphaned networks and IPs.
- Take a backup snapshot before risky changes (`rdc backup snapshot`).
- Losing a repository's password means losing its data.

## Related

- [Server Reference: commands](/en/docs/server-reference-commands)
- [Server Reference: storage](/en/docs/server-reference-storage)
- [Networking](/en/docs/networking)
- [Hub](/en/docs/hub)
