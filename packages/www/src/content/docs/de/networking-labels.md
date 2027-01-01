---
title: "Routing-Labels"
description: "Datenverkehr mit automatischen rediacc-Labels, eigenen Domains, Traefik-Labels und Middlewares zu Containern routen."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: de
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Routing-Labels

Docker-Labels in der `docker-compose.yml` sagen dem Proxy, wie er zu einem Container routen soll. `rediacc.*`-Labels werden automatisch eingefügt, und `traefik.*`-Labels werden von Hand für eigene Domains, TLS und Middlewares hinzugefügt. Das Routing-Modell beschreibt [Netzwerk](/de/docs/networking).

## Automatische Labels

`renet compose` fügt diese Labels ein. Sie werden nie von Hand geschrieben.

| Label | Bedeutung |
|---|---|
| `rediacc.service_name` | Identität des Dienstes |
| `rediacc.service_ip` | Zugewiesene Dienstadresse |
| `rediacc.network_id` | Kennung der Umgebung des Repositorys |
| `rediacc.repo_name` | Name des Repositorys |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Ports, auf denen der Dienst lauscht |

Ein Container mit nur diesen Labels erhält keine Route aus dem Internet. Interne Dienste wie Datenbanken und Caches sollten in diesem Zustand bleiben. Um einem Dienst eine automatische HTTPS-Route zu geben, fügen Sie das Label `rediacc.service_port` mit seinem HTTP-Port hinzu.

## Eigene Domain mit einem Label

`rediacc.domain` legt eine Domain fest, ohne Traefik-Regeln zu schreiben. Ein Wert ohne Punkte ist ein Kurzname, und die Basis-Domain der Maschine wird angehängt. Ein Wert mit Punkten wird unverändert verwendet.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Ist ein Maschinenname konfiguriert, erhält der Dienst zwei Routen: `cloud.example.com` und `cloud.server-1.example.com`.

## Traefik-Labels

`traefik.enable=true` weist den Proxy an, die eigenen Regeln des Containers statt einer automatischen Route zu verwenden. Die Syntax entspricht dem Standard von [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Label | Zweck |
|---|---|
| `traefik.http.routers.<name>.rule` | Routing-Regel, meist ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS über IPv4) und `websecure-v6` (HTTPS über IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` für automatische Zertifikate |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port, auf dem die Anwendung im Container lauscht |

`<name>` ist eine beliebige Kennung, die bei den Labels einer Route einheitlich ist.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Öffentliche HTTPS-Routen setzen voraus, dass die Maschinen-Infrastruktur zuerst konfiguriert ist. Siehe [TLS-Zertifikate](/de/docs/networking-tls) und [DNS und Ports](/de/docs/networking-dns-ports).

## Middlewares

Middlewares verändern Anfragen und Antworten. Deklarieren Sie eine mit Labels und hängen Sie sie an den Router.

HSTS aktivieren:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Große Uploads erlauben (hier 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Mehrere Middlewares werden mit Kommas verkettet: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Die [Traefik-Middleware-Referenz](https://doc.traefik.io/traefik/middlewares/overview/) listet die übrigen auf.

## Verwandte Themen

- [Netzwerk](/de/docs/networking)
- [TLS-Zertifikate](/de/docs/networking-tls)
- [DNS und Ports](/de/docs/networking-dns-ports)
