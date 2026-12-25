---
title: "Reitityslabelit"
description: "Reititä liikenne kontteihin automaattisilla rediacc-labeleilla, omilla verkkotunnuksilla, Traefik-labeleilla ja middlewareilla."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: fi
sourceHash: "9f0afa574613391c"
---

# Reitityslabelit

Tiedoston `docker-compose.yml` Docker-labelit kertovat välityspalvelimelle, miten liikenne reititetään konttiin. `rediacc.*`-labelit lisätään automaattisesti, ja `traefik.*`-labelit lisätään käsin omia verkkotunnuksia, TLS:ää ja middlewareja varten. Reititysmalli kuvataan sivulla [Verkko](/fi/docs/networking).

## Automaattiset labelit

`renet compose` lisää nämä labelit. Niitä ei koskaan kirjoiteta käsin.

| Label | Merkitys |
|---|---|
| `rediacc.service_name` | Palvelun identiteetti |
| `rediacc.service_ip` | Palvelulle annettu osoite |
| `rediacc.network_id` | Säilön ympäristön tunniste |
| `rediacc.repo_name` | Säilön nimi |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Portit, joita palvelu kuuntelee |

Kontti, jolla on vain nämä labelit, ei saa reittiä internetistä. Sisäisten palvelujen, kuten tietokantojen ja välimuistien, pitää pysyä tässä tilassa. Jos palvelu tarvitsee automaattisen HTTPS-reitin, lisää label `rediacc.service_port` ja sen arvoksi palvelun HTTP-portti.

## Oma verkkotunnus yhdellä labelilla

`rediacc.domain` asettaa verkkotunnuksen ilman Traefik-sääntöjen kirjoittamista. Arvo, jossa ei ole pisteitä, on lyhyt nimi, ja sen perään lisätään koneen perusverkkotunnus. Arvo, jossa on pisteitä, käytetään sellaisenaan.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Kun koneen nimi on määritetty, palvelu saa kaksi reittiä: `cloud.example.com` ja `cloud.server-1.example.com`.

## Traefik-labelit

`traefik.enable=true` kertoo välityspalvelimelle, että sen pitää käyttää kontin omia sääntöjä automaattisen reitin sijaan. Syntaksi on tavallista [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/) -syntaksia.

| Label | Tarkoitus |
|---|---|
| `traefik.http.routers.<name>.rule` | Reitityssääntö, yleensä ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS IPv4:n yli) ja `websecure-v6` (HTTPS IPv6:n yli) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` automaattisia varmenteita varten |
| `traefik.http.services.<name>.loadbalancer.server.port` | Portti, jota sovellus kuuntelee kontin sisällä |

`<name>` on mikä tahansa tunniste, joka on sama yhden reitin kaikissa labeleissa.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Julkiset HTTPS-reitit edellyttävät, että koneen infrastruktuuri on ensin määritetty. Katso [TLS-varmenteet](/fi/docs/networking-tls) ja [DNS ja portit](/fi/docs/networking-dns-ports).

## Middlewaret

Middlewaret muokkaavat pyyntöjä ja vastauksia. Määrittele middleware labeleilla ja liitä se reitittimeen.

HSTS:n käyttöönotto:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Suurten tiedostojen lähettämisen salliminen (tässä 512 Mt):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Useita middlewareja ketjutetaan pilkuilla: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Muut löytyvät [Traefikin middleware-viiteoppaasta](https://doc.traefik.io/traefik/middlewares/overview/).

## Aiheeseen liittyvää

- [Verkko](/fi/docs/networking)
- [TLS-varmenteet](/fi/docs/networking-tls)
- [DNS ja portit](/fi/docs/networking-dns-ports)
