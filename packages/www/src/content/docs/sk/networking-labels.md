---
title: "Smerovacie štítky"
description: "Smerujte prevádzku ku kontajnerom pomocou automatických štítkov rediacc, vlastných domén, štítkov Traefik a middlewarov."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: sk
sourceHash: "9f0afa574613391c"
---

# Smerovacie štítky

Štítky Docker v `docker-compose.yml` hovoria proxy, ako smerovať prevádzku ku kontajneru. Štítky `rediacc.*` sa vkladajú automaticky a štítky `traefik.*` sa pridávajú ručne pre vlastné domény, TLS a middlewary. Model smerovania opisuje [Sieť](/sk/docs/networking).

## Automatické štítky

`renet compose` vkladá tieto štítky. Nikdy sa nepíšu ručne.

| Štítok | Význam |
|---|---|
| `rediacc.service_name` | Identita služby |
| `rediacc.service_ip` | Pridelená adresa služby |
| `rediacc.network_id` | Identifikátor prostredia repozitára |
| `rediacc.repo_name` | Názov repozitára |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Porty, na ktorých služba počúva |

Kontajner iba s týmito štítkami nedostane žiadnu trasu z internetu. Interné služby, napríklad databázy a cache, by mali zostať v tomto stave. Ak má služba dostať automatickú trasu HTTPS, pridajte štítok `rediacc.service_port` s jej portom HTTP.

## Vlastná doména jedným štítkom

`rediacc.domain` nastaví doménu bez písania pravidiel Traefik. Hodnota bez bodiek je krátky názov a doplní sa k nej základná doména stroja. Hodnota s bodkami sa použije tak, ako je.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Keď je nakonfigurovaný názov stroja, služba dostane dve trasy: `cloud.example.com` a `cloud.server-1.example.com`.

## Štítky Traefik

`traefik.enable=true` hovorí proxy, aby namiesto automatickej trasy použil vlastné pravidlá kontajnera. Zápis je štandardný pre [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Štítok | Účel |
|---|---|
| `traefik.http.routers.<name>.rule` | Smerovacie pravidlo, zvyčajne ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS cez IPv4) a `websecure-v6` (HTTPS cez IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` pre automatické certifikáty |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port, na ktorom aplikácia počúva vnútri kontajnera |

`<name>` je ľubovoľný identifikátor, rovnaký vo všetkých štítkoch jednej trasy.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Verejné trasy HTTPS potrebujú najprv nakonfigurovanú infraštruktúru stroja. Pozrite si [Certifikáty TLS](/sk/docs/networking-tls) a [DNS a porty](/sk/docs/networking-dns-ports).

## Middlewary

Middlewary menia požiadavky a odpovede. Deklarujte middleware štítkami a pripojte ho k routeru.

Zapnutie HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Povolenie veľkých nahrávaných súborov (tu 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Viaceré middlewary sa reťazia čiarkami: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Ostatné uvádza [referencia middlewarov Traefik](https://doc.traefik.io/traefik/middlewares/overview/).

## Súvisiace

- [Sieť](/sk/docs/networking)
- [Certifikáty TLS](/sk/docs/networking-tls)
- [DNS a porty](/sk/docs/networking-dns-ports)
