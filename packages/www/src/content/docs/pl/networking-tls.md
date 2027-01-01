---
title: "Certyfikaty TLS"
description: "Automatyczne certyfikaty Let's Encrypt, pokrycie wildcard, eksport certyfikatów do repozytorium i synchronizacja pamięci podręcznej klienta."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: pl
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Certyfikaty TLS

Certyfikaty są wystawiane automatycznie przez Let's Encrypt. Z tokenem Cloudflare są to certyfikaty wildcard, wystawiane z weryfikacją DNS-01. Bez tokena każdy adres dostaje własny certyfikat. Dane uwierzytelniające ustawia się raz na konfigurację i są wspólne dla wszystkich maszyn. Odnawianie odbywa się na maszynie około 30 dni przed wygaśnięciem i nie wymaga żadnych działań.

## Skonfiguruj wystawianie

1. Utwórz token API Cloudflare z uprawnieniami `Zone:Zone:Read` i `Zone:DNS:Edit` dla domen, które chcesz zabezpieczyć.
2. Zapisz go i wyślij konfigurację:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Bez tokena HTTPS działa dla każdego adresu wskazującego na maszynę, o ile Let's Encrypt może tam dotrzeć do portu 443. Certyfikatów wildcard nie da się wystawić, więc każdy nowy adres prosi o własny certyfikat, a fork prosi o jeden dla każdej usługi webowej. Let's Encrypt pozwala na [50 na domenę tygodniowo](/pl/docs/limits-networking#https-routes-and-certificates).

## Co dostaje każda trasa

Z tokenem:

- **Trasy automatyczne** używają certyfikatu wildcard dla repozytorium, `*.marketing.server-1.example.com`, wystawianego przy pierwszym `rdc repo up`.
- **Forki** używają certyfikatu wildcard oryginału i nigdy nie wymagają nowego.
- **Trasy z własną domeną** (`rediacc.domain`) używają certyfikatu wildcard domeny bazowej, `*.example.com`. Ich drugi adres pod maszyną używa `*.server-1.example.com`.
- **Trasy z `tls.certresolver=letsencrypt`** dostają nazwy wildcard dodane na podstawie nazwy hosta trasy. Nazwa hosta spoza domeny bazowej dostaje certyfikat tylko dla tej nazwy.

## Użyj certyfikatu w kontenerze

Usługa, która sama czyta pliki certyfikatów, na przykład serwer poczty, włącza to etykietą `rediacc.cert_export=true` na swoim routowanym kontenerze. Maszyna zapisuje wtedy w katalogu montowania repozytorium certyfikaty dla hostów wymienionych w regułach Traefik tego repozytorium:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Eksportowane są tylko własne hosty repozytorium, więc żadne repozytorium nie może otrzymać cudzego certyfikatu. Pliki odświeżają się co kilka minut i przy każdej zmianie tras. Zamontuj katalog tylko do odczytu w pliku compose. Plik compose w podkatalogu, takim jak `mail/`, sięga do niego przez katalog nadrzędny:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Jeśli `data/tls/<domain>/` pozostaje pusty, sprawdź trzy rzeczy:

1. Routowany kontener ma `rediacc.cert_export=true`.
2. Domena występuje w jednej z jego reguł Traefik `Host` lub `HostSNI` i ma wystawiony certyfikat.
3. Eksport jest zainstalowany. `rdc machine infra push <machine>` instaluje go razem z proxy; w razie wątpliwości uruchom to polecenie ponownie.

## Pamięć podręczna certyfikatów po stronie klienta

CLI przechowuje w konfiguracji skompresowaną kopię wystawionych certyfikatów, przypisaną do domeny bazowej. Pozwala to kilku maszynom współdzielić certyfikaty i służy jako spis dostępny offline.

| Czynność | Polecenie |
|---|---|
| Pobranie z maszyny | `rdc machine infra tls pull <machine>` |
| Wysłanie na maszynę | `rdc machine infra tls push <machine>` |
| Pobranie przy sprawdzaniu stanu | `rdc machine status <machine> --sync-certs` |
| Wyświetlenie pamięci podręcznej | `rdc machine infra tls status` |
| Usunięcie nieaktualnych wpisów | `rdc config prune --certs-only` |

`rdc repo up` pobiera certyfikaty automatycznie, gdy kopia w pamięci podręcznej dla domeny bazowej ma więcej niż 6 godzin. `rdc machine infra push` wysyła pamięć podręczną na maszynę, a pierwszeństwo ma certyfikat z późniejszą datą wygaśnięcia. Każde pobranie usuwa nieaktualne wpisy tras automatycznych i certyfikaty wygasłe od ponad 7 dni.

## Powiązane

- [Sieć](/pl/docs/networking)
- [Etykiety routingu](/pl/docs/networking-labels)
- [DNS i porty](/pl/docs/networking-dns-ports)
- [Konfiguracja maszyny](/pl/docs/setup#infrastructure-configuration)
