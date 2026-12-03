---
title: "Networking"
description: "How services in isolated repositories become reachable: kernel network isolation, the reverse proxy, automatic routes and a worked deployment."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: en
---

# Networking

Every repository runs in its own isolated Docker daemon with its own loopback IP range. A reverse proxy on the machine discovers running containers from their labels and routes internet traffic to them, including TLS and TCP/UDP forwarding. This page covers the model and a complete deployment. The details live on the child pages.

For how services get loopback IPs and the `.rediacc.json` slot system, see [Services](/en/docs/services#service-networking-rediaccjson).

## Network isolation

Isolation is automatic and needs Linux kernel 6.1 or later.

- Services bind to `0.0.0.0` or `127.0.0.1` as usual. The kernel rewrites the address to the service's assigned loopback IP.
- A connection to a loopback IP outside the repository's own `/26` range is blocked, so a repository cannot reach another one. Forks are the one exception: their connections into the parent's range are redirected to the fork's own services (see [Limits](/en/docs/limits)).

## How routing works

Two components run on each machine. The route server discovers containers across all repository daemons and reads their labels. Traefik polls the route server every few seconds and applies the result: HTTP/HTTPS routing, TLS termination and TCP/UDP forwarding.

A container started with `renet compose` becomes routable without manual proxy configuration. Updating renet on a machine restarts the route server briefly. Traefik keeps serving its last known configuration meanwhile, so traffic is not interrupted and application containers are untouched.

Two label tiers control routing:

- **`rediacc.*` labels** are injected automatically. A container with only these gets an automatic route, `{service}.{repo}.{machine}.{baseDomain}`. A fork gets `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` under the parent's wildcard certificate, so a fork needs no new certificate.
- **`traefik.*` labels** are written in the compose file for custom domains, TLS and entrypoints.

See [Routing labels](/en/docs/networking-labels) for both tiers.

## Deploy a web application

This deploys an app at `app.example.com` with TLS. The database carries no Traefik labels and stays internal.

1. Configure the machine once ([Machine Setup](/en/docs/setup#infrastructure-configuration)):

   ```bash
   rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token <cloudflare-token>
   rdc machine infra push server-1
   ```

2. Point an `app.example.com` A record at the machine's public IP ([DNS and ports](/en/docs/networking-dns-ports)).
3. Add labels to the service in `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Start the repository from a Rediaccfile whose `up()` runs `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Within seconds the route is discovered and a certificate is requested, and `https://app.example.com` is live.

## Troubleshooting

Run the checks on the machine with `renet proxy status`, `renet proxy routes` and `renet proxy health`.

| Problem | Cause | Fix |
|---|---|---|
| Service missing from routes | Container stopped or labels missing | Check the container on the repository's daemon and its labels |
| Certificate not issued | DNS does not point at the machine, or the Cloudflare token is invalid | Verify DNS resolution and token permissions |
| 502 Bad Gateway | Application not listening on `loadbalancer.server.port` | Match the port to the application |
| TCP port unreachable | Port not registered | Run `rdc machine infra set <machine> --tcp-ports ...`, then `rdc machine infra push` |
| Relay (STUN/TURN) unreachable | Addresses cached at startup | Recreate the service after DNS or IP changes |

## Related

- [Routing labels](/en/docs/networking-labels)
- [TLS certificates](/en/docs/networking-tls)
- [DNS and ports](/en/docs/networking-dns-ports)
- [Services](/en/docs/services)
- [Machine Setup](/en/docs/setup)
