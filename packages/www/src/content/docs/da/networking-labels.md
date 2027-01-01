---
title: "Routing-labels"
description: "Dirigér trafik til containere med automatiske rediacc-labels, egne domæner, Traefik-labels og middlewares."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: da
sourceHash: "9f0afa574613391c"
---

# Routing-labels

Docker-labels i `docker-compose.yml` fortæller proxyen, hvordan den skal dirigere til en container. `rediacc.*`-labels indsættes automatisk, og `traefik.*`-labels tilføjes manuelt til egne domæner, TLS og middlewares. Routingmodellen er beskrevet i [Netværk](/da/docs/networking).

## Automatiske labels

`renet compose` indsætter disse labels. De skrives aldrig manuelt.

| Label | Betydning |
|---|---|
| `rediacc.service_name` | Tjenestens identitet |
| `rediacc.service_ip` | Tildelt tjenesteadresse |
| `rediacc.network_id` | Identifikator for repositoryets miljø |
| `rediacc.repo_name` | Repositoryets navn |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Porte, tjenesten lytter på |

En container med kun disse labels får ingen rute fra internettet. Interne tjenester som databaser og caches bør forblive sådan. Vil du give en tjeneste en automatisk HTTPS-rute, så tilføj labelen `rediacc.service_port` med tjenestens HTTP-port.

## Eget domæne med én label

`rediacc.domain` sætter et domæne, uden at du skriver Traefik-regler. En værdi uden punktummer er et kort navn, og maskinens basisdomæne tilføjes. En værdi med punktummer bruges, som den er.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Når et maskinnavn er konfigureret, får tjenesten to ruter: `cloud.example.com` og `cloud.server-1.example.com`.

## Traefik-labels

`traefik.enable=true` fortæller proxyen, at den skal bruge containerens egne regler i stedet for en automatisk rute. Syntaksen er standard [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Label | Formål |
|---|---|
| `traefik.http.routers.<name>.rule` | Routingregel, typisk ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS over IPv4) og `websecure-v6` (HTTPS over IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` til automatiske certifikater |
| `traefik.http.services.<name>.loadbalancer.server.port` | Den port, programmet lytter på inde i containeren |

`<name>` er en hvilken som helst identifikator, der bruges ens på tværs af labels for én rute.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Offentlige HTTPS-ruter kræver, at maskinens infrastruktur er konfigureret først. Se [TLS-certifikater](/da/docs/networking-tls) og [DNS og porte](/da/docs/networking-dns-ports).

## Middlewares

Middlewares ændrer forespørgsler og svar. Erklær en med labels, og knyt den til routeren.

Aktivér HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Tillad store uploads (her 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Flere middlewares kædes sammen med kommaer: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. [Traefiks reference for middlewares](https://doc.traefik.io/traefik/middlewares/overview/) viser resten.

## Relateret

- [Netværk](/da/docs/networking)
- [TLS-certifikater](/da/docs/networking-tls)
- [DNS og porte](/da/docs/networking-dns-ports)
