---
title: "Lastna infrastruktura brez povezave in CLI"
description: "Namestite strežnik na stroj, ločen od interneta, ter namestite in posodabljajte CLI s strežnika na lastni infrastrukturi."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: sl
sourceHash: "80255c0fef27d0d8"
---

# Lastna infrastruktura brez povezave in CLI

Na stroje, ločene od interneta, namestite strežnik iz podpisanega paketa, ki ga sestavite drugje. Ko strežnik teče, lahko CLI namestite z njega in mu naročite, da se z njega posodablja. Za običajno namestitev glejte [Namestitev na lastni infrastrukturi](/sl/docs/on-premise).

## Namestitev na stroj, ločen od interneta

1. Na stroju z dostopom do interneta sestavite paket:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Ukaz izpiše prstni odtis podpisnika. Na stroj brez interneta ga prenesite po drugi poti kot paket.

2. Paket prenesite na delovno postajo, ki doseže stroj, in začnite namestitev:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Namestitev preveri paket, ne kliče ničesar zunaj in se ustavi pri koraku licenciranja. Zapiše datoteko z zahtevo za potrdilo. Brez povezave deluje samo `--tls byo`.

3. Na stroju, ki je povezan in prijavljen, ustvarite potrdilo:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Namestitev iz 2. koraka zaženite znova z `--cert cert.json`.

Nadgradnja poteka enako, z `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Namestite CLI s strežnika

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skript prenese CLI s strežnika, s strežnika prebere kanal posodobitev in zapiše privzeto konfiguracijo, usmerjeno nanj. `rdc update` nato preverja strežnik. Spremenljivka za kanal ni potrebna.

Brez dostopa do interneta nastavite tudi lokacijo izdaj, da posodobitve prihajajo s strežnika in ne z javnega CDN:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Uporaba več strežnikov

Poimenovane konfiguracije ločujejo okolja. Vsaka hrani svoj URL strežnika uporabniških računov in žeton API, zato z menjavo konfiguracije zamenjate celoten kontekst.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Spremenljivke

| Spremenljivka | Uporablja jo | Namen |
|---|---|---|
| `REDIACC_SERVER_URL` | Namestitveni skript | URL strežnika uporabniških računov |
| `REDIACC_RELEASES_URL` | Namestitveni skript, posodabljalnik | Končna točka izdaj. Privzeto: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Namestitveni skript | Preglasi kanal posodobitev, zaznan s strežnika |
| `REDIACC_ACCOUNT_SERVER` | CLI | Preglasi strežnik uporabniških računov za vse ukaze |
| `REDIACC_UPDATE_CHANNEL` | CLI | Preglasi kanal za `rdc update` |

CLI javni šifrirni ključ strežnika, najnižjo podprto različico CLI in kanal posodobitev izve od strežnika samega, zato je potreben samo URL strežnika.

## Povezane strani

- [Namestitev na lastni infrastrukturi](/sl/docs/on-premise)
- [Licenciranje na lastni infrastrukturi](/sl/docs/on-premise-licensing)
- [Kanali izdaj](/sl/docs/release-channels)
