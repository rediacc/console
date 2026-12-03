---
title: "DNS et ports"
description: "Créez les enregistrements DNS d'une machine et redirigez les ports TCP et UDP pour la messagerie, les bases de données et les autres services non HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: fr
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS et ports

Le trafic HTTP et HTTPS est routé par nom d'hôte : le DNS doit donc pointer vers la machine. Les autres protocoles utilisent des points d'entrée TCP ou UDP enregistrés par machine. Cette page couvre les deux.

## Enregistrements DNS

Avec `--cf-dns-token` configuré, `rdc machine infra push` crée les enregistrements de la machine dans Cloudflare, et `rdc repo up` crée le générique de chaque dépôt. Les enregistrements existants sont mis à jour lorsque l'IP change.

| Enregistrement | Créé par | Sert |
|---|---|---|
| `server-1.example.com` et `*.server-1.example.com` | `rdc machine infra push` | Routes de domaines personnalisés |
| `*.marketing.server-1.example.com` | `rdc repo up` | Routes automatiques d'un dépôt |

Le générique du domaine de base `*.example.com`, nécessaire pour des labels comme `rediacc.domain=erp`, est toujours créé à la main.

Sans Cloudflare, créez les mêmes enregistrements manuellement en A (IPv4) et AAAA (IPv6). Chaque machine obtient ses propres enregistrements pointant vers sa propre IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Rediriger des ports TCP et UDP

1. Enregistrez les ports, puis poussez :

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Chaque port devient un point d'entrée nommé `tcp-<port>` ou `udp-<port>`. Poussez de nouveau après chaque modification de la liste.

2. Ajoutez des labels `traefik.tcp.*` ou `traefik.udp.*` :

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

``HostSNI(`*`)`` correspond à n'importe quel nom d'hôte, pour les protocoles qui n'envoient pas de SNI. `tls.passthrough=true` transmet la connexion TLS brute sans la déchiffrer.

Exposer une base de données sur Internet est un risque. Préférez la garder interne et vous y connecter par l'application.

## Ports préconfigurés

Ces points d'entrée existent sans `--tcp-ports`. Les points d'entrée IPv4 exigent `--public-ipv4` et les points d'entrée IPv6 exigent `--public-ipv6`.

| Port | Usage |
|---|---|
| 80, 443 | HTTP (redirige vers HTTPS) et HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Plage dynamique pour l'allocation automatique |

## Voir aussi

- [Réseau](/fr/docs/networking)
- [Labels de routage](/fr/docs/networking-labels)
- [Certificats TLS](/fr/docs/networking-tls)
