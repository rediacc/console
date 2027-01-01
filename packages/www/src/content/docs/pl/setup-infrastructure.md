---
title: "Konfiguracja ruchu publicznego"
description: "Ustaw domenę bazową, adresy publiczne i kontakt TLS dla maszyny, a następnie wyślij konfigurację proxy."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: pl
sourceHash: "3458c86c13ab5afb"
---

# Konfiguracja ruchu publicznego

Maszyna, która udostępnia repozytoria w internecie, potrzebuje domeny bazowej, adresów publicznych i kontaktu TLS. Te ustawienia infrastruktury są przechowywane w konfiguracji, a jedno polecenie wysyła ją na maszynę i wdraża reverse proxy, które kieruje ruch do usług repozytoriów.

## Skonfiguruj maszynę

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opcja | Zakres | Opis |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Maszyna | Publiczny adres IPv4 |
| `--public-ipv6 <ip>` | Maszyna | Publiczny adres IPv6 |
| `--base-domain <domain>` | Maszyna | Domena bazowa dla aplikacji |
| `--cert-email <email>` | Konfiguracja | Adres, który Let's Encrypt otrzymuje na potrzeby certyfikatów. Powiadomień o wygaśnięciu nie wysyła |
| `--cf-dns-token <token>` | Konfiguracja | Token API DNS Cloudflare do weryfikacji przy wydawaniu certyfikatu |
| `--tcp-ports <ports>` | Maszyna | Dodatkowe porty TCP do przekierowania, oddzielone przecinkami (`25,143,993`) |
| `--udp-ports <ports>` | Maszyna | Dodatkowe porty UDP do przekierowania (`53`) |

Opcje o zakresie maszyny dotyczą jednej maszyny. Opcje o zakresie konfiguracji (`--cert-email`, `--cf-dns-token`) ustawia się raz i są wspólne dla wszystkich maszyn w konfiguracji. Punkty wejściowe proxy istnieją tylko dla skonfigurowanych rodzin adresów.

Sprawdź wynik:

```bash
rdc machine infra show server-1
```

## Wyślij konfigurację

```bash
rdc machine infra push server-1
```

To polecenie wdraża odpowiedniego agenta Rediacc, konfiguruje reverse proxy i jego usługi oraz tworzy rekordy DNS w Cloudflare dla maszyny (`server-1.example.com` i `*.server-1.example.com`), gdy ustawiony jest token DNS. Brakujące rekordy są tworzone, zmienione adresy aktualizowane, a poprawne rekordy pozostają bez zmian. Bez tokenu DNS jest pomijany z ostrzeżeniem.

Rekordy wieloznaczne (wildcard) dla repozytoriów tworzy `rdc repo up`.

## Sprawdź efekt

1. Uruchom `rdc machine infra show server-1`, aby potwierdzić zapisane ustawienia.
2. Wdróż repozytorium, którego usługa ma etykietę `rediacc.service_port`.
3. Otwórz adres URL, który `rdc repo up` wypisuje na końcu wdrożenia.

Nowe trasy zaczynają działać kilka sekund po wdrożeniu.

## Współdziel certyfikaty między maszynami

Certyfikaty są zapisywane w konfiguracji. `rdc machine infra tls push <machine>` kopiuje je na maszynę, `tls pull` pobiera je z niej, a `tls status` wyświetla spis zapisanych certyfikatów. Przebieg obsługi certyfikatów opisuje strona [Sieć](/pl/docs/networking).

## Powiązane

- [Sieć](/pl/docs/networking): etykiety, trasowanie i rekordy DNS
- [Konfiguracja maszyny](/pl/docs/setup): podstawowa konfiguracja
- [Provisioning w chmurze](/pl/docs/setup-cloud-provisioning), który może skonfigurować infrastrukturę automatycznie
