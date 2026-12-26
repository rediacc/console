---
title: "Etykiety routingu"
description: "Kieruj ruch do kontenerów za pomocą automatycznych etykiet rediacc, własnych domen, etykiet Traefik i middleware."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: pl
sourceHash: "9f0afa574613391c"
---

# Etykiety routingu

Etykiety Docker w `docker-compose.yml` wskazują proxy, jak kierować ruch do kontenera. Etykiety `rediacc.*` są wstrzykiwane automatycznie, a etykiety `traefik.*` dodaje się ręcznie dla własnych domen, TLS i middleware. Model routingu opisuje strona [Sieć](/pl/docs/networking).

## Etykiety automatyczne

Te etykiety wstrzykuje `renet compose`. Nigdy nie pisze się ich ręcznie.

| Etykieta | Znaczenie |
|---|---|
| `rediacc.service_name` | Tożsamość usługi |
| `rediacc.service_ip` | Przydzielony adres usługi |
| `rediacc.network_id` | Identyfikator środowiska repozytorium |
| `rediacc.repo_name` | Nazwa repozytorium |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Porty, na których nasłuchuje usługa |

Kontener, który ma tylko te etykiety, nie dostaje trasy z internetu. Usługi wewnętrzne, takie jak bazy danych i pamięci podręczne, powinny pozostać w tym stanie. Aby nadać usłudze automatyczną trasę HTTPS, dodaj etykietę `rediacc.service_port` z jej portem HTTP.

## Własna domena jedną etykietą

`rediacc.domain` ustawia domenę bez pisania reguł Traefik. Wartość bez kropek to nazwa skrócona, do której dopisywana jest domena bazowa maszyny. Wartość z kropkami jest używana bez zmian.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Gdy skonfigurowana jest nazwa maszyny, usługa dostaje dwie trasy: `cloud.example.com` i `cloud.server-1.example.com`.

## Etykiety Traefik

`traefik.enable=true` każe proxy użyć własnych reguł kontenera zamiast automatycznej trasy. Składnia to standardowy [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Etykieta | Do czego służy |
|---|---|
| `traefik.http.routers.<name>.rule` | Reguła routingu, zwykle ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS przez IPv4) i `websecure-v6` (HTTPS przez IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` dla automatycznych certyfikatów |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port, na którym aplikacja nasłuchuje w kontenerze |

`<name>` to dowolny identyfikator, taki sam we wszystkich etykietach jednej trasy.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Publiczne trasy HTTPS wymagają najpierw skonfigurowanej infrastruktury maszyny. Zobacz [Certyfikaty TLS](/pl/docs/networking-tls) i [DNS i porty](/pl/docs/networking-dns-ports).

## Middleware

Middleware zmienia żądania i odpowiedzi. Zadeklaruj je etykietami i podłącz do routera.

Włączenie HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Zezwolenie na duże przesyłane pliki (tutaj 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Kilka middleware łączy się przecinkami: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Pozostałe opisuje [dokumentacja middleware Traefik](https://doc.traefik.io/traefik/middlewares/overview/).

## Powiązane

- [Sieć](/pl/docs/networking)
- [Certyfikaty TLS](/pl/docs/networking-tls)
- [DNS i porty](/pl/docs/networking-dns-ports)
