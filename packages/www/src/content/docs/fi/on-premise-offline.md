---
title: "On-premise ilman verkkoyhteyttä ja CLI"
description: "Asenna palvelin verkosta eristetylle koneelle sekä asenna ja päivitä CLI on-premise-palvelimelta."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: fi
sourceHash: "80255c0fef27d0d8"
---

# On-premise ilman verkkoyhteyttä ja CLI

Verkosta eristetyille koneille asennetaan muualla rakennetusta allekirjoitetusta paketista. Kun palvelin on käynnissä, CLI:n voi asentaa siltä ja määrittää päivittymään siltä. Tavallinen asennus kuvataan sivulla [On-premise-asennus](/fi/docs/on-premise).

## Asenna verkosta eristetylle koneelle

1. Rakenna paketti koneella, jolla on internetyhteys:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Komento tulostaa allekirjoittajan sormenjäljen. Toimita se eristetylle puolelle muuta reittiä kuin paketin mukana.

2. Siirrä paketti työasemalle, jolta on yhteys koneelle, ja käynnistä asennus:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Asennus todentaa paketin, ei ota mitään yhteyttä ulospäin ja pysähtyy lisensointivaiheeseen. Se kirjoittaa varmennepyyntötiedoston. Ilman verkkoyhteyttä toimii vain `--tls byo`.

3. Luo varmenne koneella, joka on verkossa ja kirjautunut sisään:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Aja vaiheen 2 asennus uudelleen valitsimella `--cert cert.json`.

Päivitä samalla tavalla komennolla `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Asenna CLI palvelimelta

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skripti lataa CLI:n palvelimelta, lukee päivityskanavan palvelimelta ja kirjoittaa oletuskonfiguraation, joka osoittaa siihen. Sen jälkeen `rdc update` tarkistaa päivitykset palvelimelta. Kanavamuuttujaa ei tarvita.

Jos internetyhteyttä ei ole, aseta myös julkaisujen sijainti, jotta päivitykset tulevat palvelimelta eivätkä julkisesta CDN:stä:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Käytä useita palvelimia

Nimetyt konfiguraatiot pitävät ympäristöt erillään. Jokainen tallentaa oman tilipalvelimensa URL-osoitteen ja API-tunnuksen, joten konfiguraation vaihtaminen vaihtaa koko kontekstin.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Muuttujat

| Muuttuja | Missä käytetään | Tarkoitus |
|---|---|---|
| `REDIACC_SERVER_URL` | Asennusskripti | Tilipalvelimen URL-osoite |
| `REDIACC_RELEASES_URL` | Asennusskripti, päivitystoiminto | Julkaisujen päätepiste. Oletus: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Asennusskripti | Korvaa palvelimelta tunnistetun päivityskanavan |
| `REDIACC_ACCOUNT_SERVER` | CLI | Korvaa tilipalvelimen kaikissa komennoissa |
| `REDIACC_UPDATE_CHANNEL` | CLI | Korvaa `rdc update` -komennon kanavan |

CLI saa palvelimen julkisen salausavaimen, vanhimman tuetun CLI-version ja päivityskanavan suoraan palvelimelta, joten vain palvelimen URL-osoite tarvitaan.

## Aiheeseen liittyvää

- [On-premise-asennus](/fi/docs/on-premise)
- [On-premise-lisensointi](/fi/docs/on-premise-licensing)
- [Julkaisukanavat](/fi/docs/release-channels)
