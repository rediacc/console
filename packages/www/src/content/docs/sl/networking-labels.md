---
title: "Oznake za usmerjanje"
description: "Usmerite promet na vsebnike s samodejnimi oznakami rediacc, lastnimi domenami, oznakami Traefik in vmesnimi sloji."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: sl
sourceHash: "9f0afa574613391c"
---

# Oznake za usmerjanje

Oznake Docker v datoteki `docker-compose.yml` povejo posredniškemu strežniku, kako usmeriti promet na vsebnik. Oznake `rediacc.*` se vstavijo samodejno, oznake `traefik.*` pa dodate ročno za lastne domene, TLS in vmesne sloje. Model usmerjanja opisuje stran [Omrežje](/sl/docs/networking).

## Samodejne oznake

`renet compose` vstavi te oznake. Nikoli jih ne pišite ročno.

| Oznaka | Pomen |
|---|---|
| `rediacc.service_name` | Identiteta storitve |
| `rediacc.service_ip` | Dodeljeni naslov storitve |
| `rediacc.network_id` | Identifikator okolja repozitorija |
| `rediacc.repo_name` | Ime repozitorija |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Vrata, na katerih storitev posluša |

Vsebnik samo s temi oznakami ne dobi poti iz interneta. Interne storitve, kot so podatkovne zbirke in predpomnilniki, naj ostanejo v tem stanju. Če želite, da storitev dobi samodejno pot HTTPS, dodajte oznako `rediacc.service_port` z njenimi vrati HTTP.

## Lastna domena z eno oznako

`rediacc.domain` nastavi domeno brez pisanja pravil Traefik. Vrednost brez pik je kratko ime, ki se mu doda osnovna domena stroja. Vrednost s pikami se uporabi takšna, kot je.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Če je nastavljeno ime stroja, storitev dobi dve poti: `cloud.example.com` in `cloud.server-1.example.com`.

## Oznake Traefik

`traefik.enable=true` pove posredniškemu strežniku, naj namesto samodejne poti uporabi vsebnikova lastna pravila. Sintaksa je standardna [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Oznaka | Namen |
|---|---|
| `traefik.http.routers.<name>.rule` | Pravilo usmerjanja, običajno ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS prek IPv4) in `websecure-v6` (HTTPS prek IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` za samodejna potrdila |
| `traefik.http.services.<name>.loadbalancer.server.port` | Vrata, na katerih aplikacija posluša znotraj vsebnika |

`<name>` je poljuben identifikator, enak v vseh oznakah ene poti.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Za javne poti HTTPS morate najprej nastaviti infrastrukturo stroja. Glejte [Potrdila TLS](/sl/docs/networking-tls) ter [DNS in vrata](/sl/docs/networking-dns-ports).

## Vmesni sloji

Vmesni sloji spreminjajo zahteve in odgovore. Posamezen sloj deklarirajte z oznakami in ga pripnite usmerjevalniku.

Vklop HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Dovoljenje za nalaganje velikih datotek (tukaj 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Več vmesnih slojev povežete z vejicami: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Ostale navaja [referenca vmesnih slojev Traefik](https://doc.traefik.io/traefik/middlewares/overview/).

## Povezane strani

- [Omrežje](/sl/docs/networking)
- [Potrdila TLS](/sl/docs/networking-tls)
- [DNS in vrata](/sl/docs/networking-dns-ports)
