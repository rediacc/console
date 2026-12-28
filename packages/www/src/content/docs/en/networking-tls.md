---
title: "TLS Certificates"
description: "Automatic Let's Encrypt certificates, wildcard coverage, exporting certificates into a repository and syncing the client cache."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: en
---

# TLS Certificates

Certificates are issued automatically through Let's Encrypt. With a Cloudflare token they are wildcard certificates, issued with the DNS-01 challenge. Without one, each address gets a certificate of its own. Credentials are set once per config and shared by all machines. Renewal happens on the machine about 30 days before expiry with no action needed.

## Configure issuance

1. Create a Cloudflare API token with `Zone:Zone:Read` and `Zone:DNS:Edit` on the domains to secure.
2. Store it and push the configuration:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Without the token, HTTPS works for every address that points to the machine, as long as Let's Encrypt can reach port 443 there. Wildcard certificates cannot be issued, so each new address asks for a certificate of its own, and a fork asks for one per web service. Let's Encrypt allows [50 per domain and week](/en/docs/limits-networking#https-routes-and-certificates).

## What each route gets

With the token:

- **Automatic routes** use a wildcard per repository, `*.marketing.server-1.example.com`, requested on the first `rdc repo up`.
- **Forks** reuse the parent's wildcard and never trigger a new request.
- **Custom-domain routes** (`rediacc.domain`) use the wildcard of the base domain, `*.example.com`. Their second address under the machine uses `*.server-1.example.com`.
- **Routes with `tls.certresolver=letsencrypt`** get wildcard names added from the route's hostname. A hostname outside the base domain gets a certificate for that name alone.

## Use a certificate inside a container

A service that reads certificate files itself, such as a mail server, opts in with the label `rediacc.cert_export=true` on its routed container. The machine then writes the certificates for the hosts named in that repository's Traefik rules to the repository mount:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Only a repository's own hosts are exported, so no repository can receive another's certificate. Files refresh every few minutes and whenever routes change. Mount the directory read-only from the compose file. A compose file in a subdirectory such as `mail/` reaches it through the parent:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

If `data/tls/<domain>/` stays empty, check three things:

1. The routed container carries `rediacc.cert_export=true`.
2. The domain appears in one of its Traefik `Host` or `HostSNI` rules and has an issued certificate.
3. The export is installed. `rdc machine infra push <machine>` installs it together with the proxy; run it again if in doubt.

## Client-side certificate cache

The CLI keeps a compressed copy of issued certificates in the config, keyed by base domain. It lets several machines share certificates and serves as an offline inventory.

| Action | Command |
|---|---|
| Pull from a machine | `rdc machine infra tls pull <machine>` |
| Push to a machine | `rdc machine infra tls push <machine>` |
| Pull while checking status | `rdc machine status <machine> --sync-certs` |
| Show the cache | `rdc machine infra tls status` |
| Remove stale entries | `rdc config prune --certs-only` |

`rdc repo up` pulls automatically when the cached copy for the base domain is older than 6 hours. `rdc machine infra push` sends the cache to the machine, and the certificate with the longer expiry wins. Every pull prunes stale automatic-route entries and certificates expired for more than 7 days.

## Related

- [Networking](/en/docs/networking)
- [Routing labels](/en/docs/networking-labels)
- [DNS and ports](/en/docs/networking-dns-ports)
- [Machine Setup](/en/docs/setup#infrastructure-configuration)
