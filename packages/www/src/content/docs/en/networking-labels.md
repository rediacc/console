---
title: "Routing Labels"
description: "Route traffic to containers with automatic rediacc labels, custom domains, Traefik labels and middlewares."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: en
---

# Routing Labels

Docker labels in `docker-compose.yml` tell the proxy how to route to a container. `rediacc.*` labels are injected automatically, and `traefik.*` labels are added by hand for custom domains, TLS and middlewares. For the routing model, see [Networking](/en/docs/networking).

## Automatic labels

`renet compose` injects these labels. They are never written by hand.

| Label | Meaning |
|---|---|
| `rediacc.service_name` | Service identity |
| `rediacc.service_ip` | Assigned service address |
| `rediacc.network_id` | Identifier of the repository's environment |
| `rediacc.repo_name` | Repository name |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Ports the service listens on |

A container with only these labels gets no route from the internet. Internal services such as databases and caches should stay in this state. To give a service an automatic HTTPS route, add the `rediacc.service_port` label with its HTTP port.

## Custom domain with one label

`rediacc.domain` sets a domain without writing Traefik rules. A value without dots is a short name, and the machine's base domain is appended. A value with dots is used as is.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

With a machine name configured, the service gets two routes: `cloud.example.com` and `cloud.server-1.example.com`.

## Traefik labels

`traefik.enable=true` tells the proxy to use the container's own rules instead of an automatic route. The syntax is standard [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Label | Purpose |
|---|---|
| `traefik.http.routers.<name>.rule` | Routing rule, usually ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS over IPv4) and `websecure-v6` (HTTPS over IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` for automatic certificates |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port the application listens on inside the container |

`<name>` is any identifier, consistent across the labels of one route.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Public HTTPS routes need the machine infrastructure configured first. See [TLS certificates](/en/docs/networking-tls) and [DNS and ports](/en/docs/networking-dns-ports).

## Middlewares

Middlewares change requests and responses. Declare one with labels and attach it to the router.

Enable HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Allow large uploads (here 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Several middlewares are chained with commas: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. The [Traefik middleware reference](https://doc.traefik.io/traefik/middlewares/overview/) lists the rest.

## Related

- [Networking](/en/docs/networking)
- [TLS certificates](/en/docs/networking-tls)
- [DNS and ports](/en/docs/networking-dns-ports)
