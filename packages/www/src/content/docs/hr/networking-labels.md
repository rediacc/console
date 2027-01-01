---
title: "Oznake za usmjeravanje"
description: "Usmjerite promet na spremnike pomoću automatskih rediacc oznaka, vlastitih domena, Traefik oznaka i middlewarea."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: hr
sourceHash: "9f0afa574613391c"
---

# Oznake za usmjeravanje

Docker oznake u `docker-compose.yml` govore proxyju kako usmjeravati promet na spremnik. Oznake `rediacc.*` ubacuju se automatski, a oznake `traefik.*` dodaju se ručno za vlastite domene, TLS i middleware. Model usmjeravanja opisan je na stranici [Umrežavanje](/hr/docs/networking).

## Automatske oznake

Ove oznake ubacuje `renet compose`. Nikad se ne pišu ručno.

| Oznaka | Značenje |
|---|---|
| `rediacc.service_name` | Identitet usluge |
| `rediacc.service_ip` | Dodijeljena adresa usluge |
| `rediacc.network_id` | Identifikator okruženja repozitorija |
| `rediacc.repo_name` | Naziv repozitorija |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Portovi na kojima usluga sluša |

Spremnik koji ima samo te oznake nema rutu s interneta. Interne usluge poput baza podataka i predmemorija trebaju ostati u tom stanju. Da bi usluga dobila automatsku HTTPS rutu, dodajte oznaku `rediacc.service_port` s njezinim HTTP portom.

## Vlastita domena jednom oznakom

`rediacc.domain` postavlja domenu bez pisanja Traefik pravila. Vrijednost bez točaka kratki je naziv kojem se dodaje osnovna domena stroja. Vrijednost s točkama koristi se takva kakva jest.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Kad je konfiguriran naziv stroja, usluga dobiva dvije rute: `cloud.example.com` i `cloud.server-1.example.com`.

## Traefik oznake

`traefik.enable=true` govori proxyju da umjesto automatske rute koristi vlastita pravila spremnika. Sintaksa je standardni [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Oznaka | Namjena |
|---|---|
| `traefik.http.routers.<name>.rule` | Pravilo usmjeravanja, obično ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS preko IPv4) i `websecure-v6` (HTTPS preko IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` za automatske certifikate |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port na kojem aplikacija sluša unutar spremnika |

`<name>` je bilo koji identifikator, isti u svim oznakama jedne rute.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Za javne HTTPS rute najprije treba konfigurirati infrastrukturu stroja. Pogledajte stranice [TLS certifikati](/hr/docs/networking-tls) i [DNS i portovi](/hr/docs/networking-dns-ports).

## Middleware

Middleware mijenja zahtjeve i odgovore. Deklarirajte ga oznakama i povežite s usmjerivačem (router).

Uključivanje HSTS-a:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Dopuštanje velikih prijenosa datoteka (ovdje 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Više middlewarea povezuje se zarezima: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Ostali su navedeni u [Traefik referenci za middleware](https://doc.traefik.io/traefik/middlewares/overview/).

## Povezano

- [Umrežavanje](/hr/docs/networking)
- [TLS certifikati](/hr/docs/networking-tls)
- [DNS i portovi](/hr/docs/networking-dns-ports)
