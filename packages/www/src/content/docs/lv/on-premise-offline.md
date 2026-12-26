---
title: "Lokālā instalācija bezsaistē un CLI"
description: "Instalējiet serveri no tīkla izolētā ierīcē un instalējiet un atjauniniet CLI no lokāli instalētā servera."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: lv
sourceHash: "80255c0fef27d0d8"
---

# Lokālā instalācija bezsaistē un CLI

No tīkla izolētās ierīcēs instalē no citur izveidotas parakstītas pakotnes. Kad serveris darbojas, CLI var instalēt no tā un iestatīt, lai tas no turienes arī atjauninās. Par standarta instalēšanu skatiet [Lokālā instalācija](/lv/docs/on-premise).

## Instalēšana no tīkla izolētā ierīcē

1. Ierīcē ar interneta piekļuvi izveidojiet pakotni:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Komanda izdrukā parakstītāja nospiedumu. Nogādājiet to izolētajā pusē atsevišķi no pakotnes, pa citu ceļu.

2. Pārvietojiet pakotni uz darbstaciju, kas sasniedz ierīci, un sāciet instalēšanu:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Instalēšana pārbauda pakotni, nesazinās ar ārējiem serveriem un apstājas pie licencēšanas soļa. Tā ieraksta sertifikāta pieprasījuma failu. Bezsaistē darbojas tikai `--tls byo`.

3. Ierīcē, kas ir tiešsaistē un kurā ir pierakstīts jūsu konts, izveidojiet sertifikātu:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Palaidiet 2. soļa instalēšanu vēlreiz ar `--cert cert.json`.

Atjauniniet tāpat, ar `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## CLI instalēšana no servera

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skripts lejupielādē CLI no servera, nolasa no servera atjauninājumu kanālu un ieraksta noklusējuma konfigurāciju, kas norāda uz to. Pēc tam `rdc update` pārbauda serveri. Kanāla mainīgais nav vajadzīgs.

Ja interneta piekļuves nav, iestatiet arī laidienu atrašanās vietu, lai atjauninājumi nāktu no servera, nevis no publiskā CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Vairāku serveru lietošana

Nosauktas konfigurācijas nodala vides vienu no otras. Katrā glabājas savs kontu servera URL un API pilnvara, tāpēc, pārslēdzot konfigurāciju, pārslēdzas viss konteksts.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Mainīgie

| Mainīgais | Kas lieto | Nolūks |
|---|---|---|
| `REDIACC_SERVER_URL` | Instalēšanas skripts | Kontu servera URL |
| `REDIACC_RELEASES_URL` | Instalēšanas skripts, atjauninātājs | Laidienu galapunkts. Noklusējums: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Instalēšanas skripts | Aizstāj no servera noteikto atjauninājumu kanālu |
| `REDIACC_ACCOUNT_SERVER` | CLI | Aizstāj kontu serveri visām komandām |
| `REDIACC_UPDATE_CHANNEL` | CLI | Aizstāj `rdc update` kanālu |

Servera šifrēšanas publisko atslēgu, mazāko atbalstīto CLI versiju un atjauninājumu kanālu CLI uzzina no paša servera, tāpēc vajadzīgs tikai servera URL.

## Saistītās lapas

- [Lokālā instalācija](/lv/docs/on-premise)
- [Lokālās instalācijas licencēšana](/lv/docs/on-premise-licensing)
- [Laidienu kanāli](/lv/docs/release-channels)
