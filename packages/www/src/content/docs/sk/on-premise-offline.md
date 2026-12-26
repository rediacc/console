---
title: "On-premise offline a CLI"
description: "Nainštalujte server na stroj v izolovanej sieti a inštalujte a aktualizujte CLI zo servera on-premise."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: sk
sourceHash: "80255c0fef27d0d8"
---

# On-premise offline a CLI

Stroje v izolovanej sieti (air-gapped) sa inštalujú z podpísaného inštalačného balíka vytvoreného inde. Keď server beží, CLI sa dá nainštalovať z neho a nastaviť tak, aby sa z neho aktualizovalo. Štandardnú inštaláciu opisuje [Inštalácia on-premise](/sk/docs/on-premise).

## Inštalácia na stroj v izolovanej sieti

1. Na stroji s prístupom na internet vytvorte balík:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Príkaz vypíše odtlačok podpisovateľa. K izolovanému stroju ho preneste inou cestou než balík.

2. Preneste balík na pracovnú stanicu, ktorá sa dostane k stroju, a spustite inštaláciu:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Inštalácia overí balík, nevolá žiadnu vonkajšiu službu a zastaví sa pri kroku licencovania. Zapíše súbor so žiadosťou o certifikát. Offline funguje iba `--tls byo`.

3. Na stroji, ktorý je online a prihlásený, vytvorte certifikát:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Spustite znova inštaláciu z kroku 2 s `--cert cert.json`.

Na vyššiu verziu prejdete rovnako, príkazom `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Inštalácia CLI zo servera

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skript stiahne CLI zo servera, prečíta z neho kanál aktualizácií a zapíše predvolenú konfiguráciu, ktorá naň ukazuje. `rdc update` potom kontroluje tento server. Premennú pre kanál netreba.

Bez prístupu na internet nastavte aj umiestnenie vydaní, aby aktualizácie prichádzali zo servera, a nie z verejnej CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Používanie viacerých serverov

Pomenované konfigurácie držia prostredia oddelene. Každá ukladá vlastnú URL servera účtov a token API, takže prepnutím konfigurácie prepnete celý kontext.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Premenné

| Premenná | Používa ju | Účel |
|---|---|---|
| `REDIACC_SERVER_URL` | Inštalačný skript | URL servera účtov |
| `REDIACC_RELEASES_URL` | Inštalačný skript, aktualizátor | Koncový bod vydaní. Predvolene: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Inštalačný skript | Prepíše kanál aktualizácií zistený zo servera |
| `REDIACC_ACCOUNT_SERVER` | CLI | Prepíše server účtov pre všetky príkazy |
| `REDIACC_UPDATE_CHANNEL` | CLI | Prepíše kanál pre `rdc update` |

CLI sa verejný šifrovací kľúč servera, minimálnu podporovanú verziu CLI a kanál aktualizácií dozvie zo samotného servera, takže potrebná je iba URL servera.

## Súvisiace

- [Inštalácia on-premise](/sk/docs/on-premise)
- [Licencovanie on-premise](/sk/docs/on-premise-licensing)
- [Kanály vydaní](/sk/docs/release-channels)
