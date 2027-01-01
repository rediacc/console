---
title: "Maršrutizavimo žymos"
description: "Nukreipkite srautą į konteinerius su automatinėmis rediacc žymomis, nuosavais domenais, Traefik žymomis ir tarpinėmis programomis."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: lt
sourceHash: "9f0afa574613391c"
---

# Maršrutizavimo žymos

Docker žymos faile `docker-compose.yml` nurodo tarpiniam serveriui, kaip nukreipti srautą į konteinerį. `rediacc.*` žymos įterpiamos automatiškai, o `traefik.*` žymos nuosaviems domenams, TLS ir tarpinėms programoms (middleware) pridedamos rankiniu būdu. Apie maršrutizavimo modelį žr. [Tinklas](/lt/docs/networking).

## Automatinės žymos

Šias žymas įterpia `renet compose`. Jos niekada nerašomos rankiniu būdu.

| Žyma | Reikšmė |
|---|---|
| `rediacc.service_name` | Paslaugos tapatybė |
| `rediacc.service_ip` | Priskirtas paslaugos adresas |
| `rediacc.network_id` | Saugyklos aplinkos identifikatorius |
| `rediacc.repo_name` | Saugyklos pavadinimas |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Prievadai, kurių klausosi paslauga |

Konteineris, turintis tik šias žymas, negauna jokio maršruto iš interneto. Vidinės paslaugos, tokios kaip duomenų bazės ir podėliai, turėtų likti tokios būsenos. Kad paslauga gautų automatinį HTTPS maršrutą, pridėkite žymą `rediacc.service_port` su jos HTTP prievadu.

## Nuosavas domenas viena žyma

`rediacc.domain` nustato domeną nerašant Traefik taisyklių. Reikšmė be taškų yra trumpasis vardas, prie kurio pridedamas įrenginio bazinis domenas. Reikšmė su taškais naudojama tokia, kokia yra.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Kai sukonfigūruotas įrenginio vardas, paslauga gauna du maršrutus: `cloud.example.com` ir `cloud.server-1.example.com`.

## Traefik žymos

`traefik.enable=true` nurodo tarpiniam serveriui naudoti paties konteinerio taisykles vietoj automatinio maršruto. Sintaksė yra standartinė [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Žyma | Paskirtis |
|---|---|
| `traefik.http.routers.<name>.rule` | Maršrutizavimo taisyklė, paprastai ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS per IPv4) ir `websecure-v6` (HTTPS per IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` automatiniams sertifikatams |
| `traefik.http.services.<name>.loadbalancer.server.port` | Prievadas, kurio programa klausosi konteinerio viduje |

`<name>` yra bet koks identifikatorius, vienodas visose vieno maršruto žymose.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Viešiems HTTPS maršrutams pirmiausia reikia sukonfigūruoti įrenginio infrastruktūrą. Žr. [TLS sertifikatai](/lt/docs/networking-tls) ir [DNS ir prievadai](/lt/docs/networking-dns-ports).

## Tarpinės programos (middleware)

Tarpinės programos keičia užklausas ir atsakymus. Aprašykite ją žymomis ir priskirkite maršrutizatoriui.

Įjunkite HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Leiskite įkelti didelius failus (čia iki 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Kelios tarpinės programos sujungiamos kableliais: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Kitos išvardytos [Traefik tarpinių programų žinyne](https://doc.traefik.io/traefik/middlewares/overview/).

## Susiję puslapiai

- [Tinklas](/lt/docs/networking)
- [TLS sertifikatai](/lt/docs/networking-tls)
- [DNS ir prievadai](/lt/docs/networking-dns-ports)
