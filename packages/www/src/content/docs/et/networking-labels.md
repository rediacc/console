---
title: "Marsruutimissildid"
description: "Marsruudi liiklus konteineritesse automaatsete rediacc siltide, kohandatud domeenide, Traefiki siltide ja vahevaradega."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: et
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Marsruutimissildid

Failis `docker-compose.yml` olevad Dockeri sildid ütlevad proksile, kuidas konteinerisse marsruutida. Sildid `rediacc.*` süstitakse automaatselt ja sildid `traefik.*` lisatakse käsitsi kohandatud domeenide, TLS-i ja vahevarade jaoks. Marsruutimismudeli kohta vaata [Võrgundus](/et/docs/networking).

## Automaatsed sildid

`renet compose` süstib need sildid. Neid ei kirjutata kunagi käsitsi.

| Silt | Tähendus |
|---|---|
| `rediacc.service_name` | Teenuse identiteet |
| `rediacc.service_ip` | Määratud teenuse aadress |
| `rediacc.network_id` | Hoidla keskkonna identifikaator |
| `rediacc.repo_name` | Hoidla nimi |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Pordid, mida teenus kuulab |

Konteiner ainult nende siltidega ei saa internetist ühtegi marsruuti. Sisemised teenused, näiteks andmebaasid ja vahemälud, peaksid jääma sellesse olekusse. Et anda teenusele automaatne HTTPS-marsruut, lisa silt `rediacc.service_port` selle HTTP-pordiga.

## Kohandatud domeen ühe sildiga

`rediacc.domain` seab domeeni ilma Traefiki reegleid kirjutamata. Väärtus ilma punktideta on lühinimi ja masina baasdomeen lisatakse. Punktidega väärtust kasutatakse sellisena.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Seadistatud masinanimega saab teenus kaks marsruuti: `cloud.example.com` ja `cloud.server-1.example.com`.

## Traefiki sildid

`traefik.enable=true` ütleb proksile, et kasutada konteineri enda reegleid automaatse marsruudi asemel. Süntaks on standardne [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Silt | Otstarve |
|---|---|
| `traefik.http.routers.<name>.rule` | Marsruutimisreegel, tavaliselt ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS IPv4 kaudu) ja `websecure-v6` (HTTPS IPv6 kaudu) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` automaatsete sertifikaatide jaoks |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port, mida rakendus konteineri sees kuulab |

`<name>` on mis tahes identifikaator, mis on ühe marsruudi siltide lõikes järjepidev.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Avalikud HTTPS-marsruudid vajavad esmalt seadistatud masina infrastruktuuri. Vaata [TLS-sertifikaadid](/et/docs/networking-tls) ja [DNS ja pordid](/et/docs/networking-dns-ports).

## Vahevarad

Vahevarad muudavad päringuid ja vastuseid. Deklareeri üks siltidega ja ühenda see ruuteriga.

HSTS-i lubamine:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Suurte üleslaadimiste lubamine (siin 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Mitu vahevara aheldatakse komadega: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Ülejäänud loetleb [Traefiki vahevarade viide](https://doc.traefik.io/traefik/middlewares/overview/).

## Seotud

- [Võrgundus](/et/docs/networking)
- [TLS-sertifikaadid](/et/docs/networking-tls)
- [DNS ja pordid](/et/docs/networking-dns-ports)
