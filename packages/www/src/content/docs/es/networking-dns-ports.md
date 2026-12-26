---
title: DNS y puertos
description: "Crea registros DNS para una máquina y reenvía puertos TCP y UDP para correo, bases de datos y otros servicios que no son HTTP."
category: Guides
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: es
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS y puertos

El tráfico HTTP y HTTPS se enruta por nombre de host, así que el DNS debe apuntar a la máquina. Los demás protocolos usan puntos de entrada TCP o UDP registrados por máquina. Esta página cubre ambos.

## Registros DNS

Con `--cf-dns-token` configurado, `rdc machine infra push` crea en Cloudflare los registros de la máquina, y `rdc repo up` crea el comodín de cada repositorio. Los registros existentes se actualizan cuando cambia la IP.

| Registro | Lo crea | Sirve |
|---|---|---|
| `server-1.example.com` y `*.server-1.example.com` | `rdc machine infra push` | Rutas con dominio personalizado |
| `*.marketing.server-1.example.com` | `rdc repo up` | Rutas automáticas de un repositorio |

El comodín del dominio base `*.example.com`, necesario para etiquetas como `rediacc.domain=erp`, se crea siempre a mano.

Sin Cloudflare, crea los mismos registros a mano como A (IPv4) y AAAA (IPv6). Cada máquina tiene sus propios registros que apuntan a su propia IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Reenviar puertos TCP y UDP

1. Registra los puertos y haz push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Cada puerto se convierte en un punto de entrada llamado `tcp-<port>` o `udp-<port>`. Vuelve a hacer push tras cada cambio de la lista.

2. Añade etiquetas `traefik.tcp.*` o `traefik.udp.*`:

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

``HostSNI(`*`)`` coincide con cualquier nombre de host, para los protocolos que no envían SNI. `tls.passthrough=true` reenvía la conexión TLS en bruto sin descifrarla.

Exponer una base de datos a internet es un riesgo. Es preferible mantenerla interna y conectarse a través de la aplicación.

## Puertos preconfigurados

Estos puntos de entrada existen sin `--tcp-ports`. Los puntos de entrada IPv4 necesitan `--public-ipv4` y los IPv6 necesitan `--public-ipv6`.

| Puerto | Uso |
|---|---|
| 80, 443 | HTTP (redirige a HTTPS) y HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Rango dinámico para asignación automática |

## Relacionado

- [Redes](/es/docs/networking)
- [Etiquetas de enrutamiento](/es/docs/networking-labels)
- [Certificados TLS](/es/docs/networking-tls)
