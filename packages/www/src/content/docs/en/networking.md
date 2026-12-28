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

Every repository runs in its own isolated Docker daemon with its own private address range. A reverse proxy on the machine discovers running containers from their labels and routes internet traffic to them, including TLS and TCP/UDP forwarding. This page covers the model and a complete deployment. The details live on the child pages.

For how services get their addresses and the `.rediacc.json` slot system, see [Services](/en/docs/services-networking).

## Network isolation

Isolation is automatic and needs Linux kernel 6.1 or later.

- Services bind to `0.0.0.0` or `127.0.0.1` as usual. Each one still ends up on its own assigned address.
- A repository cannot reach the services of another repository. Forks are handled the same way: a connection a fork makes to its parent's addresses reaches the fork's own services, so a fork never touches the parent (see [Limits](/en/docs/limits)).

## How routing works

A Traefik reverse proxy on each machine picks up running containers from all repositories within seconds, reads their labels and applies the result: HTTP/HTTPS routing, TLS termination and TCP/UDP forwarding.

A container with the `rediacc.service_port` label that is started with `renet compose` becomes routable without manual proxy configuration. Updating the Rediacc agent on a machine does not interrupt traffic: the proxy keeps serving its last known configuration and application containers are untouched.

Two label tiers control routing:

- **`rediacc.*` labels** are injected automatically. A service that also sets `rediacc.service_port` gets an automatic route, `{service}.{repo}.{machine}.{baseDomain}`. A fork gets `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. With a Cloudflare token it uses the parent's wildcard certificate. Without one, each address gets [a certificate of its own](/en/docs/networking-tls).
- **`traefik.*` labels** are written in the compose file for custom domains, TLS and entrypoints.

See [Routing labels](/en/docs/networking-labels) for both tiers.

## Deploy a web application

This deploys an app at `app.example.com` with TLS. The database carries no Traefik labels and stays internal.

1. Configure the machine once ([Machine Setup](/en/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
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

The Rediacc agent on the machine reports the state of the proxy, its routes and their health. From the workstation:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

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
