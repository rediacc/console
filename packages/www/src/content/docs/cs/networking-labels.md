---
title: "Směrovací štítky"
description: "Směrujte provoz do kontejnerů pomocí automatických štítků rediacc, vlastních domén, štítků Traefik a middlewarů."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: cs
sourceHash: "9f0afa574613391c"
---

# Směrovací štítky

Štítky Dockeru v `docker-compose.yml` říkají proxy, jak směrovat provoz do kontejneru. Štítky `rediacc.*` se vkládají automaticky, štítky `traefik.*` se přidávají ručně pro vlastní domény, TLS a middlewary. Model směrování popisuje stránka [Síť](/cs/docs/networking).

## Automatické štítky

Tyto štítky vkládá `renet compose`. Ručně se nikdy nepíší.

| Štítek | Význam |
|---|---|
| `rediacc.service_name` | Identita služby |
| `rediacc.service_ip` | Přidělená adresa služby |
| `rediacc.network_id` | Identifikátor prostředí repozitáře |
| `rediacc.repo_name` | Název repozitáře |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Porty, na kterých služba naslouchá |

Kontejner jen s těmito štítky nemá z internetu žádnou trasu. Interní služby, například databáze a mezipaměti, by v tomto stavu měly zůstat. Má-li služba dostat automatickou trasu HTTPS, přidejte štítek `rediacc.service_port` s jejím portem HTTP.

## Vlastní doména jedním štítkem

`rediacc.domain` nastaví doménu bez psaní pravidel pro Traefik. Hodnota bez teček je krátký název a doplní se za ni základní doména stroje. Hodnota s tečkami se použije tak, jak je.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Je-li nastaven název stroje, služba dostane dvě trasy: `cloud.example.com` a `cloud.server-1.example.com`.

## Štítky Traefik

`traefik.enable=true` říká proxy, aby místo automatické trasy použila vlastní pravidla kontejneru. Syntaxe je standardní [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Štítek | Účel |
|---|---|
| `traefik.http.routers.<name>.rule` | Směrovací pravidlo, obvykle ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS přes IPv4) a `websecure-v6` (HTTPS přes IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` pro automatické certifikáty |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port, na kterém aplikace naslouchá uvnitř kontejneru |

`<name>` je libovolný identifikátor, stejný ve všech štítcích jedné trasy.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Veřejné trasy HTTPS vyžadují, aby byla nejprve nastavena infrastruktura stroje. Viz [Certifikáty TLS](/cs/docs/networking-tls) a [DNS a porty](/cs/docs/networking-dns-ports).

## Middlewary

Middlewary upravují požadavky a odpovědi. Deklarujte middleware pomocí štítků a připojte ho k routeru.

Zapnutí HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Povolení velkých nahrávaných souborů (zde 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Více middlewarů se řetězí čárkami: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Ostatní uvádí [referenční přehled middlewarů Traefik](https://doc.traefik.io/traefik/middlewares/overview/).

## Související

- [Síť](/cs/docs/networking)
- [Certifikáty TLS](/cs/docs/networking-tls)
- [DNS a porty](/cs/docs/networking-dns-ports)
