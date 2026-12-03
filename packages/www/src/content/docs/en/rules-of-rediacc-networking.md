---
title: "Networking Rules"
description: "Loopback addresses, service names, routes, port forwarding and storage inside a Rediacc repository."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: en
---

# Networking Rules

Each repository has its own Docker daemon and its own block of loopback addresses, and each service gets one address from it. These rules describe how services find each other, how traffic reaches them from outside, and where their data lives.

## Addresses and isolation

- **One address per service.** Services bind to `0.0.0.0` or `localhost`, and the kernel redirects the bind to the service's own address. Binding to `${SERVICE_IP}` still works but is not required.
- **Health checks** may use `localhost` or `${SERVICE_IP}`.
- **Port conflicts between repositories cannot occur.**
- **Repositories cannot reach each other.** The kernel blocks connections to addresses outside the repository's own range. The one exception is a fork, whose connections into its parent's range are redirected to the fork's own services, so it reads its own copy of the data and never the parent's.
- **Plain `docker run` has no network.** The repository daemon disables bridge networking, so a container started by hand has only loopback. Use `renet compose`, or pass `--network host` to a one-off container.

## Service names

Services connect to each other by compose service name, such as `db` or `redis`. Each name resolves to the right address inside the repository. Docker's own DNS names do not work in host networking.

Do not store `${DB_IP}` or raw addresses in files or databases. A fork redirects its parent's addresses, but only one generation: a fork of a fork still holds addresses that lead nowhere. Names always resolve correctly.

## Routes

The compose service name is the first part of the route URL.

| Repository | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Forks reuse the parent's wildcard certificate, so they need no new certificate. Custom domains use Traefik labels and belong to the original repository, so they are not fork-friendly. Domain and TLS setup is in [Public Traffic Setup](/en/docs/setup-infrastructure).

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
- The datastore is a fixed-size pool. `rdc machine status <machine> --system` shows free space, and `rdc datastore resize` grows it. See [Datastores](/en/docs/setup-datastore).

## Related

- [Rules of Rediacc](/en/docs/rules-of-rediacc)
- [Networking](/en/docs/networking)
- [Services](/en/docs/services)
