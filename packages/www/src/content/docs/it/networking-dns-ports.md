---
title: "DNS e porte"
description: "Crea i record DNS di una macchina e inoltra le porte TCP e UDP per posta, database e altri servizi non HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: it
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS e porte

Il traffico HTTP e HTTPS viene instradato per nome host, quindi il DNS deve puntare alla macchina. Gli altri protocolli usano entrypoint TCP o UDP registrati per macchina. Questa pagina tratta entrambi.

## Record DNS

Con `--cf-dns-token` configurato, `rdc machine infra push` crea in Cloudflare i record della macchina, e `rdc repo up` crea il wildcard per repository. Un record esistente viene aggiornato quando l'IP cambia.

| Record | Creato da | Serve |
|---|---|---|
| `server-1.example.com` e `*.server-1.example.com` | `rdc machine infra push` | Route con dominio personalizzato |
| `*.marketing.server-1.example.com` | `rdc repo up` | Route automatiche di un repository |

Il wildcard del dominio base `*.example.com`, necessario per etichette come `rediacc.domain=erp`, si crea sempre a mano.

Senza Cloudflare, crea gli stessi record a mano come A (IPv4) e AAAA (IPv6). Ogni macchina ha propri record che puntano al proprio IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Inoltrare porte TCP e UDP

1. Registra le porte, poi esegui il push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Ogni porta diventa un entrypoint chiamato `tcp-<port>` o `udp-<port>`. Esegui di nuovo il push dopo ogni modifica dell'elenco.

2. Aggiungi etichette `traefik.tcp.*` o `traefik.udp.*`:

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

``HostSNI(`*`)`` corrisponde a qualsiasi nome host, per i protocolli che non inviano SNI. `tls.passthrough=true` inoltra la connessione TLS grezza senza decifrarla.

Esporre un database a internet è un rischio. Meglio tenerlo interno e connettersi tramite l'applicazione.

## Porte preconfigurate

Questi entrypoint esistono senza `--tcp-ports`. Gli entrypoint IPv4 richiedono `--public-ipv4` e quelli IPv6 richiedono `--public-ipv6`.

| Porta | Uso |
|---|---|
| 80, 443 | HTTP (con reindirizzamento a HTTPS) e HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Intervallo dinamico per l'allocazione automatica |

## Correlati

- [Networking](/it/docs/networking)
- [Etichette di routing](/it/docs/networking-labels)
- [Certificati TLS](/it/docs/networking-tls)
