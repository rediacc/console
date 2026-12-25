---
title: "Etiquetas de Encaminhamento"
description: "Encaminhe o tráfego para contentores com etiquetas rediacc automáticas, domínios personalizados, etiquetas Traefik e middlewares."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: pt
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Etiquetas de Encaminhamento

As etiquetas Docker no `docker-compose.yml` indicam ao proxy como encaminhar para um contentor. As etiquetas `rediacc.*` são injetadas automaticamente, e as etiquetas `traefik.*` são acrescentadas à mão para domínios personalizados, TLS e middlewares. Para o modelo de encaminhamento, consulte [Rede](/pt/docs/networking).

## Etiquetas automáticas

O `renet compose` injeta estas etiquetas. Nunca são escritas à mão.

| Etiqueta | Significado |
|---|---|
| `rediacc.service_name` | Identidade do serviço |
| `rediacc.service_ip` | Endereço do serviço atribuído |
| `rediacc.network_id` | Identificador do ambiente do repositório |
| `rediacc.repo_name` | Nome do repositório |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Portas em que o serviço escuta |

Um contentor só com estas etiquetas não recebe nenhuma rota a partir da internet. Os serviços internos, como as bases de dados e as caches, devem ficar neste estado. Para dar a um serviço uma rota HTTPS automática, adicione a etiqueta `rediacc.service_port` com a respetiva porta HTTP.

## Domínio personalizado com uma etiqueta

O `rediacc.domain` define um domínio sem escrever regras Traefik. Um valor sem pontos é um nome curto, e o domínio base da máquina é acrescentado. Um valor com pontos é usado tal como está.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Com um nome de máquina configurado, o serviço recebe duas rotas: `cloud.example.com` e `cloud.server-1.example.com`.

## Etiquetas Traefik

O `traefik.enable=true` indica ao proxy que use as regras do próprio contentor em vez de uma rota automática. A sintaxe é a do [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/) padrão.

| Etiqueta | Finalidade |
|---|---|
| `traefik.http.routers.<name>.rule` | Regra de encaminhamento, normalmente ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS sobre IPv4) e `websecure-v6` (HTTPS sobre IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` para certificados automáticos |
| `traefik.http.services.<name>.loadbalancer.server.port` | Porta em que a aplicação escuta dentro do contentor |

O `<name>` é qualquer identificador, coerente entre as etiquetas de uma mesma rota.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

As rotas HTTPS públicas precisam primeiro da infraestrutura da máquina configurada. Consulte [Certificados TLS](/pt/docs/networking-tls) e [DNS e portas](/pt/docs/networking-dns-ports).

## Middlewares

Os middlewares alteram pedidos e respostas. Declare um com etiquetas e associe-o ao router.

Ativar o HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Permitir envios grandes (aqui 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Vários middlewares encadeiam-se com vírgulas: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. A [referência de middlewares do Traefik](https://doc.traefik.io/traefik/middlewares/overview/) lista os restantes.

## Relacionado

- [Rede](/pt/docs/networking)
- [Certificados TLS](/pt/docs/networking-tls)
- [DNS e portas](/pt/docs/networking-dns-ports)
