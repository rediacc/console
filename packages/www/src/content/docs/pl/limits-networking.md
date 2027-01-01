---
title: Porty, trasy i certyfikaty
description: Jakie porty otwiera Rediacc, jak udostępnić kolejne oraz limity tras HTTPS i certyfikatów.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: pl
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Porty, trasy i certyfikaty

Maszyna nie otwiera żadnych portów, dopóki nie skonfigurujesz publicznego adresu IP poleceniem `rdc machine infra set <machine> --public-ipv4 <ip>`. Potem otwarty jest niewielki, stały zestaw, a reszta pozostaje zamknięta, dopóki o nią nie poprosisz.

## Porty otwarte domyślnie

| Port | Protokół | Przeznaczenie |
|---|---|---|
| 80 | TCP | HTTP, obsługiwany przez Traefik |
| 443 | TCP | HTTPS, obsługiwany przez Traefik |
| 10000-10010 | TCP | Zakres dla przekierowań TCP zarządzanych przez Rediacc |

Porty 80 i 443 różnią się od zwykłych portów TCP. Reverse proxy porównuje każde żądanie z jawną tablicą tras. Żądanie dla domeny bez skonfigurowanej usługi otrzymuje 404 i nigdy nie dociera do kodu aplikacji.

## Otwieranie kolejnego portu

Porty baz danych, pamięci podręcznych, brokerów wiadomości, DNS i poczty są domyślnie zamknięte. Aby udostępnić port jednej usługi, dodaj etykiety w jej pliku compose:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Aby otworzyć port dla wszystkich usług na maszynie:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Unikaj udostępniania na zewnątrz portów baz danych i pamięci podręcznych. Usługi webowe korzystają z automatycznych tras HTTPS, a usługi przechowujące dane pozostają wewnętrzne.

## Trasy HTTPS i certyfikaty

Każda usługa z etykietą `rediacc.service_port` otrzymuje automatycznie jedną trasę HTTPS. Liczbę tras ogranicza tylko limit 61 usług na repozytorium.

Certyfikaty pochodzą z Let's Encrypt, który pozwala na 50 nowych na zarejestrowaną domenę tygodniowo. To, jak szybko ten limit się wyczerpie, zależy od [tokena Cloudflare](/pl/docs/networking-tls#configure-issuance):

- **Z tokenem** każde repozytorium dostaje jeden certyfikat wildcard przy pierwszym wdrożeniu, a jego forki z niego korzystają. 50 nowych repozytoriów pod jedną domeną w ciągu tygodnia wyczerpuje limit.
- **Bez tokena** każdy adres dostaje własny certyfikat, więc nowy fork prosi o jeden dla każdej usługi webowej. 50 nowych adresów w ciągu tygodnia wyczerpuje limit.

## Powiązane

- [Sieć](/pl/docs/networking)
- [Limity i przydziały](/pl/docs/limits)
