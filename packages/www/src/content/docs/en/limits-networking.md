---
title: Ports, Routes and Certificates
description: Which ports Rediacc opens, how to expose more, and the HTTPS route and certificate limits.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: en
---

# Ports, Routes and Certificates

A machine opens no ports until a public IP is configured with `rdc machine infra set <machine> --public-ipv4 <ip>`. After that, a small fixed set is open and everything else stays closed until requested.

## Ports open by default

| Port | Protocol | Purpose |
|---|---|---|
| 80 | TCP | HTTP, handled by Traefik |
| 443 | TCP | HTTPS, handled by Traefik |
| 10000-10010 | TCP | Range for Rediacc-managed TCP forwarding |

Ports 80 and 443 differ from raw TCP ports. The reverse proxy checks every request against an explicit routing table. A request for a domain with no configured service gets a 404 and never reaches application code.

## Open another port

Databases, caches, message brokers, DNS and mail ports are closed by default. To expose a port from one service, add labels in its compose file:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

To open a port for every service on a machine:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Avoid exposing database or cache ports externally. Web services use automatic HTTPS routes, and storage services stay internal.

## HTTPS routes and certificates

Each service with the `rediacc.service_port` label gets one HTTPS route automatically. The number of routes is limited only by the 61-service cap of the repository.

Certificates come from Let's Encrypt, which allows 50 new ones per registered domain per week. How fast that cap is reached depends on the [Cloudflare token](/en/docs/networking-tls#configure-issuance):

- **With a token**, each repository gets one wildcard certificate on its first deployment, and its forks use it. 50 new repositories under one domain in a week reach the cap.
- **Without a token**, each address gets a certificate of its own, so a new fork asks for one per web service. 50 new addresses in a week reach the cap.

## Related

- [Networking](/en/docs/networking)
- [Limits & Quotas](/en/docs/limits)
