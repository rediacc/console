---
title: "Útválasztási címkék"
description: "A forgalom konténerekhez irányítása automatikus rediacc címkékkel, egyéni domainekkel, Traefik-címkékkel és middleware-ekkel."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: hu
sourceHash: "9f0afa574613391c"
---

# Útválasztási címkék

A `docker-compose.yml` fájlban lévő Docker-címkék mondják meg a proxynak, hogyan irányítsa a forgalmat egy konténerhez. A `rediacc.*` címkék automatikusan bekerülnek, a `traefik.*` címkéket pedig kézzel kell megadni egyéni domainekhez, TLS-hez és middleware-ekhez. Az útválasztási modellt a [Hálózatkezelés](/hu/docs/networking) oldal írja le.

## Automatikus címkék

Ezeket a címkéket a `renet compose` adja hozzá. Kézzel soha nem kell megírni őket.

| Címke | Jelentés |
|---|---|
| `rediacc.service_name` | A szolgáltatás azonosítása |
| `rediacc.service_ip` | A szolgáltatáshoz rendelt cím |
| `rediacc.network_id` | Az adattár környezetének azonosítója |
| `rediacc.repo_name` | Az adattár neve |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | A portok, amelyeken a szolgáltatás figyel |

Az a konténer, amelyen csak ezek a címkék vannak, az internetről nem kap útvonalat. A belső szolgáltatások, például az adatbázisok és a gyorsítótárak, maradjanak ebben az állapotban. Ha egy szolgáltatásnak automatikus HTTPS-útvonalat szeretne adni, vegye fel a `rediacc.service_port` címkét a HTTP-portjával.

## Egyéni domain egyetlen címkével

A `rediacc.domain` Traefik-szabályok írása nélkül állít be domaint. A pont nélküli érték rövid név, és a gép alapdomainje fűződik hozzá. A pontot tartalmazó érték változtatás nélkül érvényes.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Ha a gépnév be van állítva, a szolgáltatás két útvonalat kap: `cloud.example.com` és `cloud.server-1.example.com`.

## Traefik-címkék

A `traefik.enable=true` azt mondja a proxynak, hogy az automatikus útvonal helyett a konténer saját szabályait használja. A szintaxis megegyezik a szabványos [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Címke | Cél |
|---|---|
| `traefik.http.routers.<name>.rule` | Útválasztási szabály, általában ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS IPv4-en) és `websecure-v6` (HTTPS IPv6-on) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` az automatikus tanúsítványokhoz |
| `traefik.http.services.<name>.loadbalancer.server.port` | A port, amelyen az alkalmazás a konténeren belül figyel |

A `<name>` tetszőleges azonosító, amely egy útvonal címkéiben végig azonos.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

A nyilvános HTTPS-útvonalakhoz előbb be kell állítani a gép infrastruktúráját. Lásd [TLS-tanúsítványok](/hu/docs/networking-tls) és [DNS és portok](/hu/docs/networking-dns-ports).

## Middleware-ek

A middleware-ek a kéréseket és a válaszokat módosítják. Címkékkel deklarálja őket, majd kapcsolja a routerhez.

A HSTS bekapcsolása:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Nagy feltöltések engedélyezése (itt 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Több middleware vesszővel fűzhető össze: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. A többit a [Traefik middleware-referencia](https://doc.traefik.io/traefik/middlewares/overview/) sorolja fel.

## Kapcsolódó oldalak

- [Hálózatkezelés](/hu/docs/networking)
- [TLS-tanúsítványok](/hu/docs/networking-tls)
- [DNS és portok](/hu/docs/networking-dns-ports)
