---
title: "On-premise: offline i CLI"
description: "Zainstaluj serwer na maszynie odciętej od sieci oraz instaluj i aktualizuj CLI z serwera on-premise."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: pl
sourceHash: "80255c0fef27d0d8"
---

# On-premise: offline i CLI

Maszyny odcięte od sieci instaluje się z podpisanego pakietu zbudowanego gdzie indziej. Gdy serwer działa, można z niego zainstalować CLI i ustawić, aby z niego się aktualizowało. Instalację standardową opisuje [Instalacja on-premise](/pl/docs/on-premise).

## Instalacja na maszynie odciętej od sieci

1. Na maszynie z dostępem do internetu zbuduj pakiet:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Polecenie wyświetli odcisk klucza podpisującego. Przekaż go do odciętej sieci inną drogą niż pakiet.

2. Przenieś pakiet na stację roboczą, która ma dostęp do maszyny, i rozpocznij instalację:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Instalacja weryfikuje pakiet, nie łączy się z żadnym zewnętrznym serwerem i zatrzymuje się na kroku licencjonowania. Zapisuje plik żądania certyfikatu. Offline działa tylko `--tls byo`.

3. Na maszynie z dostępem do sieci i po zalogowaniu wystaw certyfikat:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Uruchom ponownie instalację z kroku 2 z `--cert cert.json`.

Aktualizację wykonuje się tak samo, poleceniem `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Instalacja CLI z serwera

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skrypt pobiera CLI z serwera, odczytuje z niego kanał aktualizacji i zapisuje domyślną konfigurację, która na niego wskazuje. `rdc update` sprawdza wtedy ten serwer. Zmienna kanału nie jest potrzebna.

Bez dostępu do internetu ustaw też lokalizację wydań, aby aktualizacje pochodziły z serwera, a nie z publicznego CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Korzystanie z kilku serwerów

Nazwane konfiguracje rozdzielają środowiska. Każda przechowuje własny adres URL serwera kont i token API, więc przełączenie konfiguracji przełącza cały kontekst.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Zmienne

| Zmienna | Używana przez | Przeznaczenie |
|---|---|---|
| `REDIACC_SERVER_URL` | Skrypt instalacyjny | Adres URL serwera kont |
| `REDIACC_RELEASES_URL` | Skrypt instalacyjny, aktualizator | Punkt końcowy wydań. Domyślnie: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Skrypt instalacyjny | Zastępuje kanał aktualizacji wykryty z serwera |
| `REDIACC_ACCOUNT_SERVER` | CLI | Zastępuje serwer kont dla wszystkich poleceń |
| `REDIACC_UPDATE_CHANNEL` | CLI | Zastępuje kanał dla `rdc update` |

CLI samo pobiera z serwera jego publiczny klucz szyfrowania, minimalną obsługiwaną wersję CLI i kanał aktualizacji, więc potrzebny jest tylko adres URL serwera.

## Powiązane

- [Instalacja on-premise](/pl/docs/on-premise)
- [Licencjonowanie on-premise](/pl/docs/on-premise-licensing)
- [Kanały wydań](/pl/docs/release-channels)
