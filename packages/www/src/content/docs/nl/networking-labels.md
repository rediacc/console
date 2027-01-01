---
title: "Routeringslabels"
description: "Routeer verkeer naar containers met automatische rediacc-labels, eigen domeinen, Traefik-labels en middlewares."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: nl
sourceHash: "9f0afa574613391c"
---

# Routeringslabels

Docker-labels in `docker-compose.yml` vertellen de proxy hoe verkeer naar een container moet worden gerouteerd. `rediacc.*`-labels worden automatisch toegevoegd, en `traefik.*`-labels voegt u handmatig toe voor eigen domeinen, TLS en middlewares. Zie [Netwerken](/nl/docs/networking) voor het routeringsmodel.

## Automatische labels

`renet compose` voegt deze labels toe. U schrijft ze nooit zelf.

| Label | Betekenis |
|---|---|
| `rediacc.service_name` | Identiteit van de dienst |
| `rediacc.service_ip` | Toegewezen adres van de dienst |
| `rediacc.network_id` | Identificatie van de omgeving van de repository |
| `rediacc.repo_name` | Naam van de repository |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Poorten waarop de dienst luistert |

Een container met alleen deze labels krijgt geen route vanaf internet. Interne diensten zoals databases en caches laat u het beste zo. Wilt u een dienst een automatische HTTPS-route geven, voeg dan het label `rediacc.service_port` met de HTTP-poort van de dienst toe.

## Eigen domein met één label

`rediacc.domain` stelt een domein in zonder dat u Traefik-regels schrijft. Een waarde zonder punten is een korte naam, en het basisdomein van de machine wordt erachter gezet. Een waarde met punten wordt ongewijzigd gebruikt.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Als er een machinenaam is ingesteld, krijgt de dienst twee routes: `cloud.example.com` en `cloud.server-1.example.com`.

## Traefik-labels

`traefik.enable=true` vertelt de proxy de eigen regels van de container te gebruiken in plaats van een automatische route. De syntaxis is de standaardsyntaxis van [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Label | Doel |
|---|---|
| `traefik.http.routers.<name>.rule` | Routeringsregel, meestal ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS via IPv4) en `websecure-v6` (HTTPS via IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` voor automatische certificaten |
| `traefik.http.services.<name>.loadbalancer.server.port` | Poort waarop de applicatie in de container luistert |

`<name>` is een naam die u zelf kiest. Gebruik in alle labels van één route dezelfde naam.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Voor openbare HTTPS-routes moet eerst de machine-infrastructuur zijn ingesteld. Zie [TLS-certificaten](/nl/docs/networking-tls) en [DNS en poorten](/nl/docs/networking-dns-ports).

## Middlewares

Middlewares passen verzoeken en antwoorden aan. Declareer een middleware met labels en koppel die aan de router.

HSTS inschakelen:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Grote uploads toestaan (hier 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Meerdere middlewares schakelt u met komma's achter elkaar: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. De [middlewarereferentie van Traefik](https://doc.traefik.io/traefik/middlewares/overview/) noemt de overige.

## Gerelateerd

- [Netwerken](/nl/docs/networking)
- [TLS-certificaten](/nl/docs/networking-tls)
- [DNS en poorten](/nl/docs/networking-dns-ports)
