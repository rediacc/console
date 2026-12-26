---
title: "Maršrutēšanas etiķetes"
description: "Maršrutējiet datplūsmu uz konteineriem ar automātiskajām rediacc etiķetēm, pielāgotiem domēniem, Traefik etiķetēm un starpprogrammatūru."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: lv
sourceHash: "9f0afa574613391c"
---

# Maršrutēšanas etiķetes

Docker etiķetes failā `docker-compose.yml` norāda starpniekserverim, kā maršrutēt uz konteineru. `rediacc.*` etiķetes tiek pievienotas automātiski, bet `traefik.*` etiķetes pievieno ar roku pielāgotiem domēniem, TLS un starpprogrammatūrai. Par maršrutēšanas modeli skatiet [Tīkls](/lv/docs/networking).

## Automātiskās etiķetes

Šīs etiķetes pievieno `renet compose`. Ar roku tās nekad neraksta.

| Etiķete | Nozīme |
|---|---|
| `rediacc.service_name` | Pakalpojuma identitāte |
| `rediacc.service_ip` | Piešķirtā pakalpojuma adrese |
| `rediacc.network_id` | Repozitorija vides identifikators |
| `rediacc.repo_name` | Repozitorija nosaukums |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Porti, kuros pakalpojums klausās |

Konteiners, kam ir tikai šīs etiķetes, nesaņem maršrutu no interneta. Iekšējiem pakalpojumiem, piemēram, datubāzēm un kešatmiņām, jāpaliek šādā stāvoklī. Lai pakalpojums saņemtu automātisku HTTPS maršrutu, pievienojiet etiķeti `rediacc.service_port` ar tā HTTP portu.

## Pielāgots domēns ar vienu etiķeti

`rediacc.domain` iestata domēnu, nerakstot Traefik kārtulas. Vērtība bez punktiem ir īss nosaukums, kam pievieno ierīces bāzes domēnu. Vērtība ar punktiem tiek lietota tāda, kāda ir.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Ja ir konfigurēts ierīces nosaukums, pakalpojums saņem divus maršrutus: `cloud.example.com` un `cloud.server-1.example.com`.

## Traefik etiķetes

`traefik.enable=true` norāda starpniekserverim automātiskā maršruta vietā lietot paša konteinera kārtulas. Sintakse ir standarta [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Etiķete | Nolūks |
|---|---|
| `traefik.http.routers.<name>.rule` | Maršrutēšanas kārtula, parasti ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS pār IPv4) un `websecure-v6` (HTTPS pār IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` automātiskiem sertifikātiem |
| `traefik.http.services.<name>.loadbalancer.server.port` | Ports, kurā lietotne klausās konteinera iekšienē |

`<name>` ir jebkurš identifikators, kas visās viena maršruta etiķetēs ir vienāds.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Publiskiem HTTPS maršrutiem vispirms jābūt konfigurētai ierīces infrastruktūrai. Skatiet [TLS sertifikāti](/lv/docs/networking-tls) un [DNS un porti](/lv/docs/networking-dns-ports).

## Starpprogrammatūra

Starpprogrammatūra maina pieprasījumus un atbildes. Deklarējiet to ar etiķetēm un piesaistiet maršrutētājam.

HSTS ieslēgšana:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Lielu augšupielāžu atļaušana (šeit 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Vairākas starpprogrammatūras saķēdē ar komatiem: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Pārējās ir uzskaitītas [Traefik starpprogrammatūras uzziņā](https://doc.traefik.io/traefik/middlewares/overview/).

## Saistītās lapas

- [Tīkls](/lv/docs/networking)
- [TLS sertifikāti](/lv/docs/networking-tls)
- [DNS un porti](/lv/docs/networking-dns-ports)
