---
title: Konfiguraation rakenne
description: CLI:n konfiguraatiotiedosto, mitä kukin osio sisältää ja miten sitä muokataan turvallisesti
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: fi
sourceHash: "498de775a1d24bed"
---

# Konfiguraation rakenne

Jokainen konfiguraatio on yksi JSON-tiedosto hakemistossa `~/.config/rediacc/`. Oletus on `rediacc.json`, ja nimetty konfiguraatio käyttää nimeään tiedostonimenä (`production.json`). Kentät on ryhmitelty käyttötarkoituksen mukaan, ja ylimmän tason `schemaVersion` (tällä hetkellä `3`) antaa CLI:n hylätä tiedostot, joita se ei ymmärrä.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Osiot

| Osio | Sisältö |
|---|---|
| `id`, `version` | Kiinteä UUID ja jokaisen muutoksen myötä kasvava laskuri, jolla havaitaan samanaikaiset muokkaukset konfiguraatiovarastossa |
| `defaults` | Oletusarvot, jotka eivät ole arkaluonteisia, kuten `machine`, `language` ja `universalUser` |
| `credentials` | SSH-avainpari ja tunnetut isännät sekä DNS API -tunnus |
| `resources.machines` | SSH-yhteystiedot konetta kohti |
| `resources.repositories` | Kunkin säilön GUID ja levyavain |
| `resources.backupStrategies` | Aikataulu, tila, säilytysaika ja kohteet |
| `infra` | Varmenne- ja DNS-asetukset |
| `encryption.mode` | `plaintext` (oletus) tai `master-password` |
| `remote` | Mukana vain, kun konfiguraatio synkronoidaan [salattuun konfiguraatiovarastoon](/fi/docs/config-storage) |

Kun käytössä on `master-password`, jokainen salaisuus salataan erikseen, ja salasanaa kysytään vain, kun komento lukee salaisuuden. Siksi `rdc machine list` ei koskaan kysy sitä.

## Turvallinen muokkaaminen

Käytä mieluummin CLI:tä kuin tekstieditoria.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` muuttaa yhden arvon. Arkaluonteiset kentät vaativat valitsimen `--current`, joka todistaa, että vanha arvo tunnetaan.
- Salaisuutta ei koskaan kirjoiteta komentoriville. `-` lukee sen stdinistä, jolloin se ei päädy komentotulkin historiaan eikä prosessiluetteloon. Yksi kutsu lukee yhden arvon, joten `config field unset` poistaa ensin vanhan arvon, ja sitten `--current null` kertoo, ettei arvoa ole. Arvo, joka ei ole salainen, kuten portti, voi jäädä komentoon.
- `config edit` avaa ihmisille editorin, jossa salaisuudet on peitetty. `--dump` tulostaa vain luku -muotoisen kopion, jota skriptit ja agentit voivat käyttää turvallisesti.
- `config audit` listaa jokaisen muutoksen, eston ja paljastuksen.

Tiedostossa on SSH-avaimia, levyavaimia ja tunnuksia, joten se kirjoitetaan oikeuksilla `0600`. Älä koskaan jaa sitä tai lisää sitä versionhallintaan. Arkaluonteiset kentät on [oletuksena peitetty](/fi/docs/ai-agents-safety), ja ne näkyvät selväkielisinä vain valitsimella `--reveal` vuorovaikutteisessa päätteessä.

## Synkronoidut konfiguraatiot

Synkronoitu konfiguraatio lähettää vain salattua sisältöä, ja palvelin hylkää kirjoituksen, joka yrittää muuttaa arkaluonteista arvoa todistamatta vanhaa tai josta puuttuu suojattu kenttä. Katso [Konfiguraatiovaraston turvallisuus](/fi/docs/config-storage-security) ja [Turvallisuusmalli](/fi/docs/security-model).

## Aiheeseen liittyvää

- [Arkkitehtuuri](/fi/docs/architecture)
- [Konfiguraatiovarasto](/fi/docs/config-storage)
- [Rekisteröinti ja synkronointi](/fi/docs/config-storage-sync)
