---
title: "Migrating Compose Files"
description: "Adapt a docker-compose.yml for a Rediacc repository: host networking, service names and automatic binding."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: en
---

# Migrating Compose Files

Every repository runs its own Docker daemon, and each of its services gets its own address. A compose file written for ordinary Docker needs a few deletions before it runs under `renet compose`, the command of the Rediacc agent that starts the services. Nothing needs to be added.

`rdc repo import-check` lists the changes a compose file needs, checked against the rules a repository applies. See [Check the app first](/en/docs/migration#check-the-app-first).

## Before and after

Traditional file:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Repository file:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## What changes

1. **Remove `ports:` mappings.** Host networking ignores them. To expose a service over HTTP, add the `rediacc.service_port` label. TCP and UDP forwarding use `rediacc.tcp_ports` and `rediacc.udp_ports`.
2. **Remove `network_mode`.** `renet compose` sets host networking on every service.
3. **Keep restart policies.** They are handled automatically, and stopped containers are recovered by a watchdog.
4. **Connect by service name.** Each service name resolves to the right address inside the repository, for example `postgres` or `redis`. Raw IPs in connection strings, especially ones stored in databases or config files, break fork isolation. Names resolve correctly in every fork.
5. **Leave binding alone.** A service can listen on `0.0.0.0` or `localhost` and still end up on its own address. Port conflicts between repositories cannot occur.

A service's address is also available as `{SERVICE}_IP`: the service name in uppercase, hyphens replaced with underscores. The service `listmonk-app` becomes `LISTMONK_APP_IP`. Explicit binding to it is optional.

## Blocked settings

`privileged: true`, `pid: host`, `ipc: host` and host bind mounts to system paths are rejected. Do not set the labels that `renet compose` injects, such as `rediacc.service_ip`. The labels to set by hand are listed under [Routing Labels](/en/docs/networking-labels).

## Check the result

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

If a service misbehaves, confirm it started through `renet compose` and not `docker compose`.

## Related

- [Migration Guide](/en/docs/migration)
- [Services](/en/docs/services-networking) for address assignment
- [Networking](/en/docs/networking) for routes and domains
- [Rules of Rediacc](/en/docs/rules-of-rediacc)
