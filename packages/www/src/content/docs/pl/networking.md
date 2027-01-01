---
title: "Sieć"
description: "Jak usługi w izolowanych repozytoriach stają się osiągalne: izolacja sieciowa w jądrze, reverse proxy, automatyczne trasy i przykład wdrożenia."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: pl
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Sieć

Każde repozytorium działa we własnym izolowanym demonie Docker z własnym prywatnym zakresem adresów. Reverse proxy na maszynie wykrywa działające kontenery po ich etykietach i kieruje do nich ruch z internetu, także z TLS i przekazywaniem TCP/UDP. Ta strona opisuje model i pełne wdrożenie. Szczegóły są na podstronach.

O tym, jak usługi dostają adresy, i o systemie slotów `.rediacc.json` przeczytasz na stronie [Sieć usług](/pl/docs/services-networking).

## Izolacja sieciowa

Izolacja jest automatyczna i wymaga jądra Linux 6.1 lub nowszego.

- Usługi nasłuchują jak zwykle na `0.0.0.0` lub `127.0.0.1`. Mimo to każda trafia na własny przydzielony adres.
- Repozytorium nie może dotrzeć do usług innego repozytorium. Tak samo jest z forkami: połączenie forka z adresami oryginału trafia do usług samego forka, więc fork nigdy nie ma kontaktu z oryginałem (zobacz [Limity i przydziały](/pl/docs/limits)).

## Jak działa routing

Reverse proxy Traefik na każdej maszynie w ciągu kilku sekund wychwytuje działające kontenery ze wszystkich repozytoriów, czyta ich etykiety i stosuje wynik: routing HTTP/HTTPS, terminację TLS i przekazywanie TCP/UDP.

Kontener z etykietą `rediacc.service_port` uruchomiony przez `renet compose` jest osiągalny przez proxy bez jego ręcznej konfiguracji. Aktualizacja agenta Rediacc na maszynie nie przerywa ruchu: proxy nadal działa według ostatniej znanej konfiguracji, a kontenery aplikacji pozostają nietknięte.

Routingiem sterują dwa poziomy etykiet:

- **Etykiety `rediacc.*`** są wstrzykiwane automatycznie. Usługa, która ustawia też `rediacc.service_port`, dostaje trasę automatyczną, `{service}.{repo}.{machine}.{baseDomain}`. Fork dostaje `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Z tokenem Cloudflare używa certyfikatu wildcard oryginału. Bez tokena każdy adres dostaje [własny certyfikat](/pl/docs/networking-tls).
- **Etykiety `traefik.*`** zapisuje się w pliku compose dla własnych domen, TLS i entrypointów.

Oba poziomy opisują [Etykiety routingu](/pl/docs/networking-labels).

## Wdróż aplikację internetową

Ten przykład wdraża aplikację pod `app.example.com` z TLS. Baza danych nie ma etykiet Traefik i pozostaje wewnętrzna.

1. Skonfiguruj maszynę jeden raz ([Konfiguracja maszyny](/pl/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Skieruj rekord A `app.example.com` na publiczny adres IP maszyny ([DNS i porty](/pl/docs/networking-dns-ports)).
3. Dodaj etykiety do usługi w `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Uruchom repozytorium z Rediaccfile, którego funkcja `up()` wykonuje `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

W ciągu kilku sekund trasa zostaje wykryta, proxy prosi o certyfikat, a `https://app.example.com` działa.

## Rozwiązywanie problemów

Agent Rediacc na maszynie podaje stan proxy, jego trasy i ich stan. Ze stacji roboczej:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problem | Przyczyna | Rozwiązanie |
|---|---|---|
| Usługi nie ma w trasach | Kontener zatrzymany lub brak etykiet | Sprawdź kontener w demonie repozytorium i jego etykiety |
| Certyfikat nie został wystawiony | DNS nie wskazuje maszyny lub token Cloudflare jest nieprawidłowy | Sprawdź rozwiązywanie DNS i uprawnienia tokena |
| 502 Bad Gateway | Aplikacja nie nasłuchuje na `loadbalancer.server.port` | Dopasuj port do aplikacji |
| Port TCP nieosiągalny | Port niezarejestrowany | Uruchom `rdc machine infra set <machine> --tcp-ports ...`, a potem `rdc machine infra push` |
| Przekaźnik (STUN/TURN) nieosiągalny | Adresy zapamiętane przy starcie | Utwórz usługę ponownie po zmianie DNS lub IP |

## Powiązane

- [Etykiety routingu](/pl/docs/networking-labels)
- [Certyfikaty TLS](/pl/docs/networking-tls)
- [DNS i porty](/pl/docs/networking-dns-ports)
- [Usługi](/pl/docs/services)
- [Konfiguracja maszyny](/pl/docs/setup)
