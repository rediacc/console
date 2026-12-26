---
title: "DNS og porte"
description: "Opret DNS-poster til en maskine, og videresend TCP- og UDP-porte til mail, databaser og andre tjenester, der ikke bruger HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: da
sourceHash: "0a67d9157e3a0917"
---

# DNS og porte

HTTP- og HTTPS-trafik dirigeres efter værtsnavn, så DNS skal pege på maskinen. Andre protokoller bruger TCP- eller UDP-indgangspunkter, der registreres pr. maskine. Denne side dækker begge dele.

## DNS-poster

Når `--cf-dns-token` er konfigureret, opretter `rdc machine infra push` maskinens poster i Cloudflare, og `rdc repo up` opretter wildcard-posten for hvert repository. Eksisterende poster opdateres, når IP-adressen ændres.

| Post | Oprettes af | Bruges til |
|---|---|---|
| `server-1.example.com` og `*.server-1.example.com` | `rdc machine infra push` | Ruter til egne domæner |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatiske ruter for ét repository |

Wildcard-posten på basisdomænet `*.example.com`, som labels som `rediacc.domain=erp` kræver, oprettes altid manuelt.

Uden Cloudflare skal du oprette de samme poster manuelt som A (IPv4) og AAAA (IPv6). Hver maskine får sine egne poster, der peger på dens egen IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Videresend TCP- og UDP-porte

1. Registrer portene, og push derefter:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Hver port bliver til et indgangspunkt med navnet `tcp-<port>` eller `udp-<port>`. Push igen efter hver ændring af listen.

2. Tilføj labels med `traefik.tcp.*` eller `traefik.udp.*`:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Almindelig SMTP: ingen SNI, match enhver vært
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS videresendes, programmet afslutter TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` matcher ethvert værtsnavn til protokoller, der ikke sender SNI. `tls.passthrough=true` videresender den rå TLS-forbindelse uden at dekryptere den.

Det er en risiko at gøre en database tilgængelig på internettet. Hold den helst intern, og opret forbindelse gennem programmet.

## Forudkonfigurerede porte

Disse indgangspunkter findes uden `--tcp-ports`. IPv4-indgangspunkter kræver `--public-ipv4`, og IPv6-indgangspunkter kræver `--public-ipv6`.

| Port | Brug |
|---|---|
| 80, 443 | HTTP (omdirigerer til HTTPS) og HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynamisk område til automatisk tildeling |

## Relateret

- [Netværk](/da/docs/networking)
- [Routing-labels](/da/docs/networking-labels)
- [TLS-certifikater](/da/docs/networking-tls)
