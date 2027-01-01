---
title: "Etiketter för routning"
description: "Dirigera trafik till containrar med automatiska rediacc-etiketter, egna domäner, Traefik-etiketter och middleware."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: sv
sourceHash: "9f0afa574613391c"
---

# Etiketter för routning

Docker-etiketter i `docker-compose.yml` talar om för proxyn hur den ska dirigera trafik till en container. `rediacc.*`-etiketter läggs till automatiskt, och `traefik.*`-etiketter lägger du till för hand för egna domäner, TLS och middleware. Modellen för routning beskrivs i [Nätverk](/sv/docs/networking).

## Automatiska etiketter

`renet compose` lägger till de här etiketterna. De skrivs aldrig för hand.

| Etikett | Betydelse |
|---|---|
| `rediacc.service_name` | Tjänstens identitet |
| `rediacc.service_ip` | Tilldelad adress för tjänsten |
| `rediacc.network_id` | Identifierare för repositoryts miljö |
| `rediacc.repo_name` | Repositoryts namn |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Portar som tjänsten lyssnar på |

En container med bara dessa etiketter får ingen rutt från internet. Interna tjänster som databaser och cachar bör förbli så. Vill du ge en tjänst en automatisk HTTPS-rutt lägger du till etiketten `rediacc.service_port` med tjänstens HTTP-port.

## Egen domän med en etikett

`rediacc.domain` anger en domän utan att du skriver Traefik-regler. Ett värde utan punkter är ett kortnamn, och maskinens basdomän läggs till. Ett värde med punkter används som det är.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

När ett maskinnamn är konfigurerat får tjänsten två rutter: `cloud.example.com` och `cloud.server-1.example.com`.

## Traefik-etiketter

`traefik.enable=true` talar om för proxyn att använda containerns egna regler i stället för en automatisk rutt. Syntaxen är den vanliga för [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Etikett | Syfte |
|---|---|
| `traefik.http.routers.<name>.rule` | Regel för routning, oftast ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS över IPv4) och `websecure-v6` (HTTPS över IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` för automatiska certifikat |
| `traefik.http.services.<name>.loadbalancer.server.port` | Porten som applikationen lyssnar på i containern |

`<name>` är en valfri identifierare, som ska vara densamma i alla etiketter för en rutt.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Publika HTTPS-rutter kräver att maskinens infrastruktur är konfigurerad först. Se [TLS-certifikat](/sv/docs/networking-tls) och [DNS och portar](/sv/docs/networking-dns-ports).

## Middleware

Middleware ändrar förfrågningar och svar. Deklarera en med etiketter och koppla den till routern.

Aktivera HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Tillåt stora uppladdningar (här 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Flera middleware kedjas med komman: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Resten finns i [Traefiks referens för middleware](https://doc.traefik.io/traefik/middlewares/overview/).

## Relaterat

- [Nätverk](/sv/docs/networking)
- [TLS-certifikat](/sv/docs/networking-tls)
- [DNS och portar](/sv/docs/networking-dns-ports)
