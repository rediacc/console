---
title: "Etichete de rutare"
description: "Direcționați traficul către containere cu etichete rediacc automate, domenii proprii, etichete Traefik și middleware-uri."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: ro
sourceHash: "9f0afa574613391c"
---

# Etichete de rutare

Etichetele Docker din `docker-compose.yml` îi spun proxy-ului cum să direcționeze traficul către un container. Etichetele `rediacc.*` sunt injectate automat, iar etichetele `traefik.*` se adaugă manual pentru domenii proprii, TLS și middleware-uri. Pentru modelul de rutare, consultați [Rețea](/ro/docs/networking).

## Etichete automate

`renet compose` injectează aceste etichete. Ele nu se scriu niciodată manual.

| Etichetă | Semnificație |
|---|---|
| `rediacc.service_name` | Identitatea serviciului |
| `rediacc.service_ip` | Adresa atribuită serviciului |
| `rediacc.network_id` | Identificatorul mediului depozitului |
| `rediacc.repo_name` | Numele depozitului |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Porturile pe care ascultă serviciul |

Un container care are numai aceste etichete nu primește nicio rută din internet. Serviciile interne, cum ar fi bazele de date și cache-urile, ar trebui să rămână în această stare. Pentru ca un serviciu să primească o rută HTTPS automată, adăugați eticheta `rediacc.service_port` cu portul lui HTTP.

## Domeniu propriu cu o singură etichetă

`rediacc.domain` stabilește un domeniu fără să scrieți reguli Traefik. O valoare fără puncte este un nume scurt, la care se adaugă domeniul de bază al sistemului. O valoare cu puncte este folosită ca atare.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Când este configurat un nume de sistem, serviciul primește două rute: `cloud.example.com` și `cloud.server-1.example.com`.

## Etichete Traefik

`traefik.enable=true` îi spune proxy-ului să folosească regulile proprii ale containerului în locul unei rute automate. Sintaxa este cea standard [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Etichetă | Scop |
|---|---|
| `traefik.http.routers.<name>.rule` | Regula de rutare, de obicei ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS prin IPv4) și `websecure-v6` (HTTPS prin IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` pentru certificate automate |
| `traefik.http.services.<name>.loadbalancer.server.port` | Portul pe care ascultă aplicația în interiorul containerului |

`<name>` este orice identificator, același în toate etichetele unei rute.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Rutele HTTPS publice necesită ca infrastructura sistemului să fie configurată mai întâi. Consultați [Certificate TLS](/ro/docs/networking-tls) și [DNS și porturi](/ro/docs/networking-dns-ports).

## Middleware-uri

Middleware-urile modifică cererile și răspunsurile. Declarați unul cu etichete și atașați-l la router.

Activarea HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Permiterea încărcărilor mari (aici 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Mai multe middleware-uri se înlănțuie cu virgule: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Restul sunt descrise în [referința Traefik pentru middleware](https://doc.traefik.io/traefik/middlewares/overview/).

## Pagini conexe

- [Rețea](/ro/docs/networking)
- [Certificate TLS](/ro/docs/networking-tls)
- [DNS și porturi](/ro/docs/networking-dns-ports)
