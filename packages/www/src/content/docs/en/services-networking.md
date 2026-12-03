---
title: "Service networking"
description: "How services get loopback IPs, how containers reach each other by name, and how restart policies behave."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: en
---

# Service networking

Each repository gets its own subnet of 64 loopback addresses in the `127.x.x.x` range, and each service binds to a unique address in it. Services in different repositories can use the same ports without conflicts. For how services are exposed through the reverse proxy, see [Networking](/en/docs/networking).

## The service map

`.rediacc.json` in the repository root maps each service name to a **slot**, and each slot is one address in the subnet:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

The file does not need to be written by hand. `rdc repo up` scans every directory that has a Rediaccfile for a compose file (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` or `compose.yaml`), adds new services to the next free slot and saves the result.

A service's address is `slot + 2` within the repository's subnet. The first two addresses and the last are reserved, so one repository holds up to 61 services (slots 0 to 60). For network ID `2816`, the base is `127.0.11.0`:

| Service | Slot | Address |
|---|---|---|
| api | 0 | `127.0.11.2` |
| postgres | 1 | `127.0.11.3` |
| redis | 2 | `127.0.11.4` |

Each address is exported to the Rediaccfile as `{SERVICE}_IP`, with the name in uppercase and hyphens turned into underscores: `listmonk-app` becomes `LISTMONK_APP_IP`.

## Use the services in compose

`renet compose` sets host networking on every service. Do not add `network_mode: host` by hand. A service can bind `0.0.0.0` or `localhost` and still ends up on its own address. To connect to another service, use its **service name**, which resolves to the right address, forks included.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Do not put `${POSTGRES_IP}` into connection strings stored in databases or config files. That bakes in a raw IP, breaks fork isolation and fails validation.

Forks get routes under the parent's subdomain, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Custom domains are skipped for forks.

## Restart policies

`restart: always`, `unless-stopped` and `on-failure` are safe to keep in compose. Rediacc replaces them with `restart: no` on the running containers, so Docker's own restart cannot resume a container from a stale state during checkpoint and restore. The original value is stored in `.rediacc.json` under `services.<name>.restart_policy`, and a machine-level watchdog restarts stopped containers according to it.

- The watchdog waits 30 seconds after a stop so it does not fight an operator who just ran `docker stop`.
- `on-failure` restarts only after a non-zero exit. A clean stop (exit 0) is not a failure and stays stopped.
- Containers stopped on purpose for a cold backup are restarted afterwards whatever their policy.
- `docker inspect` always shows `no`. The saved policy in `.rediacc.json` is the real intent.
- A saved policy that is out of date is corrected by running `rdc repo up` again, which recreates the container.

## Bridge networking is off

A repository's Docker daemon has no bridge network. A plain `docker run <image>` in a repository shell starts, but the container has only a loopback interface, no DNS and no outbound access, because loopback isolation between repositories would otherwise be bypassed. Use `renet compose` for services. For ad-hoc debugging, pass `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Related

- [Services](/en/docs/services)
- [Networking](/en/docs/networking)
- [Backup and restore](/en/docs/backup-restore)
