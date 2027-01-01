---
title: "Networking Rules"
description: "Service addresses, service names, routes, port forwarding and storage inside a Rediacc repository."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: en
---

# Networking Rules

Each repository has its own Docker daemon and its own private address range, and each service gets one address from it. These rules describe how services find each other, how traffic reaches them from outside, and where their data lives.

## Addresses and isolation

- **One address per service.** Services bind to `0.0.0.0` or `localhost`, and each one still ends up on its own address. Binding to `${SERVICE_IP}` still works but is not required.
- **Health checks** may use `localhost` or `${SERVICE_IP}`.
- **Port conflicts between repositories cannot occur.**
- **Repositories cannot reach each other.** Connections to addresses outside the repository's own range are blocked. A fork is handled too: its connections to its parent's addresses reach the fork's own services, so it reads its own copy of the data and never the parent's.
- **Plain `docker run` has no network.** The repository daemon disables bridge networking, so a container started by hand has no network access. Use `renet compose`, or pass `--network host` to a one-off container.

## Service names

Services connect to each other by compose service name, such as `db` or `redis`. Each name resolves to the right address inside the repository. Docker's own DNS names do not work in host networking.

Do not store `${DB_IP}` or raw addresses in files or databases. A fork redirects its parent's addresses, but only one generation: a fork of a fork still holds addresses that lead nowhere. Names always resolve correctly.

## Routes

The compose service name is the first part of the route URL.

| Repository | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

With a Cloudflare token, forks use the parent's wildcard certificate and need no new one. Without a token, each address of a fork gets [a certificate of its own](/en/docs/networking-tls). Custom domains use Traefik labels and belong to the original repository, so they are not fork-friendly. Domain and TLS setup is in [Public Traffic Setup](/en/docs/setup-infrastructure).

Forward non-HTTP ports with labels:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Storage

- Everything Docker stores, including images, named volumes and container layers, sits inside the encrypted repository. It is backed up and forked with the repository.
- Bind mounts under `${REDIACC_WORKING_DIR}` are recommended for clarity. Named volumes are also safe.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snapshots capture the whole repository, bind-mounted data included.
- The datastore is a fixed-size pool. `rdc machine status <machine> --system` shows free space. To enlarge it, see [Grow a datastore](/en/docs/setup-datastore#grow-a-datastore).

## Related

- [Rules of Rediacc](/en/docs/rules-of-rediacc)
- [Networking](/en/docs/networking)
- [Services](/en/docs/services)
