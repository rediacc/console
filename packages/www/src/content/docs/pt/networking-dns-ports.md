---
title: "DNS e Portas"
description: "Crie registos DNS para uma máquina e reencaminhe portas TCP e UDP para correio, bases de dados e outros serviços não HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: pt
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS e Portas

O tráfego HTTP e HTTPS é encaminhado por nome de anfitrião, pelo que o DNS tem de apontar para a máquina. Os outros protocolos usam entrypoints TCP ou UDP registados por máquina. Esta página trata de ambos.

## Registos DNS

Com `--cf-dns-token` configurado, o `rdc machine infra push` cria os registos da máquina na Cloudflare, e o `rdc repo up` cria o wildcard por repositório. Os registos existentes são atualizados quando o IP muda.

| Registo | Criado por | Serve |
|---|---|---|
| `server-1.example.com` e `*.server-1.example.com` | `rdc machine infra push` | Rotas de domínio personalizado |
| `*.marketing.server-1.example.com` | `rdc repo up` | Rotas automáticas de um repositório |

O wildcard do domínio base `*.example.com`, necessário para etiquetas como `rediacc.domain=erp`, é sempre criado à mão.

Sem a Cloudflare, crie manualmente os mesmos registos como A (IPv4) e AAAA (IPv6). Cada máquina tem os seus próprios registos a apontar para o seu próprio IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Reencaminhar portas TCP e UDP

1. Registe as portas e depois faça push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Cada porta torna-se um entrypoint com o nome `tcp-<port>` ou `udp-<port>`. Faça push de novo depois de cada alteração à lista.

2. Acrescente etiquetas `traefik.tcp.*` ou `traefik.udp.*`:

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

``HostSNI(`*`)`` corresponde a qualquer nome de anfitrião, para os protocolos que não enviam SNI. O `tls.passthrough=true` reencaminha a ligação TLS em bruto, sem a desencriptar.

Expor uma base de dados à internet é um risco. Prefira mantê-la interna e ligar-se através da aplicação.

## Portas pré-configuradas

Estes entrypoints existem sem `--tcp-ports`. Os entrypoints IPv4 precisam de `--public-ipv4` e os IPv6 precisam de `--public-ipv6`.

| Porta | Utilização |
|---|---|
| 80, 443 | HTTP (redireciona para HTTPS) e HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Intervalo dinâmico para atribuição automática |

## Relacionado

- [Rede](/pt/docs/networking)
- [Etiquetas de encaminhamento](/pt/docs/networking-labels)
- [Certificados TLS](/pt/docs/networking-tls)
