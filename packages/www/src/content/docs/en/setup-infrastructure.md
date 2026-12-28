---
title: "Public Traffic Setup"
description: "Set the base domain, public addresses and TLS contact for a machine, then push the proxy configuration."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: en
---

# Public Traffic Setup

A machine that serves repositories on the internet needs a base domain, its public addresses and a TLS contact. These infrastructure settings are stored in the config, and one push deploys the reverse proxy that routes traffic to repository services.

## Configure a machine

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Option | Scope | Description |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Machine | Public IPv4 address |
| `--public-ipv6 <ip>` | Machine | Public IPv6 address |
| `--base-domain <domain>` | Machine | Base domain for applications |
| `--cert-email <email>` | Config | Address that Let's Encrypt gets for the certificates. It sends no expiry notices |
| `--cf-dns-token <token>` | Config | Cloudflare DNS API token for the certificate challenge |
| `--tcp-ports <ports>` | Machine | Extra TCP ports to forward, comma-separated (`25,143,993`) |
| `--udp-ports <ports>` | Machine | Extra UDP ports to forward (`53`) |

Machine-scoped options apply to one machine. Config-scoped options (`--cert-email`, `--cf-dns-token`) are set once and shared by every machine in the config. Proxy entry points exist only for the address families that are configured.

Review the result:

```bash
rdc machine infra show server-1
```

## Push the configuration

```bash
rdc machine infra push server-1
```

The push deploys the matching Rediacc agent, configures the reverse proxy and its services, and creates Cloudflare DNS records for the machine (`server-1.example.com` and `*.server-1.example.com`) when a DNS token is set. Missing records are created, changed addresses are updated and correct records are left alone. Without a token, DNS is skipped with a warning.

Per-repository wildcard records are created by `rdc repo up`.

## Check the result

1. Run `rdc machine infra show server-1` to confirm the stored settings.
2. Deploy a repository whose service carries a `rediacc.service_port` label.
3. Open the URL that `rdc repo up` prints at the end of the deploy.

New routes become active a few seconds after a deploy.

## Share certificates between machines

Certificates are cached in the config. `rdc machine infra tls push <machine>` copies the cache to a machine, `tls pull` downloads from it and `tls status` lists the cached inventory. See [Networking](/en/docs/networking) for the certificate flow.

## Related

- [Networking](/en/docs/networking) for labels, routing and DNS records
- [Machine Setup](/en/docs/setup) for the base setup
- [Cloud Provisioning](/en/docs/setup-cloud-provisioning), which can configure infrastructure automatically
