---
title: "On-premise offline en de CLI"
description: "Installeer de server op een air-gapped machine, en installeer en update de CLI vanaf de on-premise-server."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: nl
sourceHash: "80255c0fef27d0d8"
---

# On-premise offline en de CLI

Air-gapped machines (zonder netwerkverbinding met buiten) installeert u vanuit een ondertekende bundel die elders is gebouwd. Zodra de server draait, kunt u de CLI vanaf die server installeren en laten bijwerken. Voor de standaardinstallatie, zie [On-premise-installatie](/nl/docs/on-premise).

## Installeren op een air-gapped machine

1. Bouw de bundel op een machine met internettoegang:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   De opdracht toont een vingerafdruk van de ondertekenaar. Breng die naar de air-gapped kant via een andere weg dan de bundel.

2. Breng de bundel naar het werkstation dat de machine kan bereiken en start de installatie:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   De installatie verifieert de bundel, maakt geen verbinding met externe diensten en stopt bij de stap voor de licentie. Ze schrijft een bestand met een certificaataanvraag. Offline werkt alleen `--tls byo`.

3. Maak het certificaat aan op een machine die online en ingelogd is:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Voer de installatie uit stap 2 opnieuw uit met `--cert cert.json`.

Upgraden gaat op dezelfde manier, met `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## De CLI vanaf de server installeren

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Het script downloadt de CLI van de server, leest het updatekanaal van de server en schrijft een standaardconfiguratie die ernaar verwijst. `rdc update` controleert daarna de server. Er is geen variabele voor het kanaal nodig.

Zonder internettoegang stelt u ook de locatie van de releases in, zodat updates van de server komen en niet van het openbare CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Meerdere servers gebruiken

Benoemde configuraties houden omgevingen gescheiden. Elke configuratie bewaart een eigen URL van de accountserver en API-token, dus wie van configuratie wisselt, wisselt de hele context.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variabelen

| Variabele | Gebruikt door | Doel |
|---|---|---|
| `REDIACC_SERVER_URL` | Installatiescript | URL van de accountserver |
| `REDIACC_RELEASES_URL` | Installatiescript, updater | Eindpunt voor releases. Standaard: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Installatiescript | Het updatekanaal dat van de server is herkend, overschrijven |
| `REDIACC_ACCOUNT_SERVER` | CLI | De accountserver voor alle opdrachten overschrijven |
| `REDIACC_UPDATE_CHANNEL` | CLI | Het kanaal voor `rdc update` overschrijven |

De CLI haalt de openbare versleutelingssleutel, de minimaal ondersteunde CLI-versie en het updatekanaal bij de server zelf op, dus alleen de URL van de server is nodig.

## Gerelateerd

- [On-premise-installatie](/nl/docs/on-premise)
- [Licenties voor on-premise](/nl/docs/on-premise-licensing)
- [Releasekanalen](/nl/docs/release-channels)
