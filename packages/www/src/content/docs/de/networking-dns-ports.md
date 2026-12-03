---
title: "DNS und Ports"
description: "DNS-Einträge für eine Maschine anlegen und TCP- und UDP-Ports für Mail, Datenbanken und andere Nicht-HTTP-Dienste weiterleiten."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: de
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS und Ports

HTTP- und HTTPS-Verkehr wird nach Hostname geroutet, daher muss DNS auf die Maschine zeigen. Andere Protokolle nutzen TCP- oder UDP-Entrypoints, die pro Maschine registriert werden. Diese Seite behandelt beides.

## DNS-Einträge

Ist `--cf-dns-token` konfiguriert, legt `rdc machine infra push` die Maschineneinträge in Cloudflare an, und `rdc repo up` legt den Wildcard-Eintrag pro Repository an. Vorhandene Einträge werden aktualisiert, wenn sich die IP ändert.

| Eintrag | Erstellt von | Bedient |
|---|---|---|
| `server-1.example.com` und `*.server-1.example.com` | `rdc machine infra push` | Routen mit eigener Domain |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatische Routen eines Repositorys |

Den Wildcard-Eintrag der Basis-Domain `*.example.com`, den Labels wie `rediacc.domain=erp` brauchen, legen Sie immer von Hand an.

Ohne Cloudflare legen Sie dieselben Einträge manuell als A (IPv4) und AAAA (IPv6) an. Jede Maschine erhält eigene Einträge, die auf ihre eigene IP zeigen.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP- und UDP-Ports weiterleiten

1. Registrieren Sie die Ports und pushen Sie dann:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Jeder Port wird zu einem Entrypoint namens `tcp-<port>` oder `udp-<port>`. Pushen Sie nach jeder Änderung der Liste erneut.

2. Fügen Sie `traefik.tcp.*`- oder `traefik.udp.*`-Labels hinzu:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Plain SMTP: no SNI, match any host
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS passthrough, the application terminates TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` passt auf jeden Hostnamen, für Protokolle, die kein SNI senden. `tls.passthrough=true` leitet die rohe TLS-Verbindung unentschlüsselt weiter.

Eine Datenbank ins Internet freizugeben ist ein Risiko. Halten Sie sie besser intern und verbinden Sie sich über die Anwendung.

## Vorkonfigurierte Ports

Diese Entrypoints existieren ohne `--tcp-ports`. IPv4-Entrypoints brauchen `--public-ipv4` und IPv6-Entrypoints brauchen `--public-ipv6`.

| Port | Verwendung |
|---|---|
| 80, 443 | HTTP (leitet auf HTTPS um) und HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynamischer Bereich für die automatische Vergabe |

## Verwandte Themen

- [Netzwerk](/de/docs/networking)
- [Routing-Labels](/de/docs/networking-labels)
- [TLS-Zertifikate](/de/docs/networking-tls)
