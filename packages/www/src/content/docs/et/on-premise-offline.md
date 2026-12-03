---
title: "Kohapealne võrguühenduseta ja CLI"
description: "Paigalda server õhkvaakumiga masinasse ning paigalda ja uuenda CLI kohapealsest serverist."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: et
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kohapealne võrguühenduseta ja CLI

Õhkvaakumiga masinad paigaldatakse mujal ehitatud allkirjastatud komplektist. Kui server töötab, saab CLI sellest paigaldada ja sellelt uuendada. Tavalise paigalduse kohta vaata [Kohapealne paigaldus](/et/docs/on-premise).

## Paigaldamine õhkvaakumiga masinasse

1. Ehita komplekt masinas, millel on internet:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Käsk prindib allkirjastaja sõrmejälje. Vii see õhkvaakumiga poolele muud teed kui komplekt.

2. Liiguta komplekt töökohta, mis masinani jõuab, ja alusta paigaldust:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Paigaldus kontrollib komplekti, ei kutsu midagi ülesvoolu ja peatub litsentsimise sammus. See kirjutab sertifikaaditaotluse faili. Võrguühenduseta töötab ainult `--tls byo`.

3. Loo sertifikaat võrgus olevas ja sisselogitud masinas:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Käivita paigaldus uuesti sammust 2 koos `--cert cert.json`.

Uuenda samamoodi, käsuga `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## CLI paigaldamine serverist

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skript laadib CLI serverist alla, loeb uuenduskanali serverist ja kirjutab vaikekonfiguratsiooni, mis sellele osutab. `rdc update` kontrollib siis serverit. Kanalimuutujat pole vaja.

Ilma internetiühenduseta sea ka väljaannete asukoht, et uuendused tuleksid serverist, mitte avalikust CDN-ist:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Mitme serveri kasutamine

Nimega konfiguratsioonid hoiavad keskkonnad lahus. Igaüks salvestab oma kontoserveri URL-i ja API tokeni, seega konfiguratsiooni vahetamine vahetab kogu konteksti.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Muutujad

| Muutuja | Kasutaja | Otstarve |
|---|---|---|
| `REDIACC_SERVER_URL` | Paigaldusskript | Kontoserveri URL |
| `REDIACC_RELEASES_URL` | Paigaldusskript, uuendaja | Väljaannete lõpp-punkt. Vaikimisi: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Paigaldusskript | Kirjuta serverist tuvastatud uuenduskanal üle |
| `REDIACC_ACCOUNT_SERVER` | CLI | Kirjuta kontoserver üle kõigi käskude jaoks |
| `REDIACC_UPDATE_CHANNEL` | CLI | Kirjuta kanal üle käsu `rdc update` jaoks |

CLI õpib serverilt serveri krüptimise avaliku võtme, toetatud CLI minimaalse versiooni ja uuenduskanali, seega on vaja ainult serveri URL-i.

## Seotud

- [Kohapealne paigaldus](/et/docs/on-premise)
- [Kohapealne litsentsimine](/et/docs/on-premise-licensing)
- [Väljalaskekanalid](/et/docs/release-channels)
