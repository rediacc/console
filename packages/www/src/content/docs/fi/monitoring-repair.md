---
title: "Valvonta: korjaaminen"
description: "Tee turvalliset korjaukset koneiden ja säilöjen kuntohavaintoihin, aseta huoltoikkuna ja korjaa ACME-haasteiden törmäykset."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: fi
sourceHash: "c839e2225723c3cc"
---

# Valvonta: korjaaminen

`rdc machine health` vain raportoi. `rdc machine repair` käsittelee havainnot, joille on turvallinen korjaus, ja tarkistaa sitten koneen uudelleen. Jokainen korjaus varmistaa ensin, että havainto on yhä olemassa, joten toinen ajo ilmoittaa, ettei tehtävää ole.

## Korjauksen suorittaminen

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Suorita valitsimella `--dry-run`, niin näet, mitä suoritettaisiin.
2. Suorita ilman sitä, jolloin oletuksena sallitut korjaukset tehdään.
3. Lue lopussa oleva uusintatarkistus. Paluukoodi on `0`, kun mitään ei ole jäljellä, `1`, kun jäljellä on varoituksia tai vain ylläpitäjän hoidettavia kohtia, ja `2`, kun jäljellä on virhe tai kriittinen havainto tai korjaus epäonnistui. Korjaus ei koskaan pääty paluukoodiin `3`.

Jokainen toimenpide kirjataan koneen lokiin tunnisteella `rediacc-repair` ja luetellaan `--output json` -tulosteen `actions`-taulukossa.

## Korjausluokat

| Luokka | Toiminta |
|---|---|
| `auto-safe` | Suoritetaan oletuksena |
| `auto-with-backup` | Suoritetaan vain valitsimella `--with-backup` onnistuneen tilannevedoksen jälkeen; epäonnistunut tilannevedos peruu korjauksen |
| `operator-only` | Ei suoriteta koskaan. Komento tulostaa, mitä on tehtävä käsin |

Kaikki, mikä poistaa nimettyä tietoa tai maksaa rahaa, on `operator-only`.

| Havainto | Korjaus |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, sitten pysäytettyjen konttien, irrallisten taltioiden ja käyttämättömien levykuvien siivous |
| `container.unhealthy`, `container.restart-loop` | Kontin uudelleenkäynnistys |
| Rediacc-palvelu ajaa yhä korvattua versiota (koodin loppuosa on `.binary.replaced`) | Havainnon koskemien säilön palvelujen uudelleenkäynnistys (vain huoltoikkunassa) |
| `cert.expiry.near` | Välityspalvelimen uudelleenkäynnistys, jotta se yrittää uusimista uudelleen |
| `acme.challenge.cname-shared` | ACME-ankkuritietueen lisääminen (alla) |
| `repo.health.warning`, `repo.health.error` | Säilön `repair()`-funktion suorittaminen |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Tulostetaan suoritettavana komentona |

Havainnot, joille ei ole korjausta, kuten SMART-virheet, lämpötila, muisti ja epäonnistunut varmuuskopion todennus, vain raportoidaan. Siivous ei koske koskaan hubin käyttäjien kotihakemistoihin.

## Huoltoikkuna

Osa korjauksista suoritetaan vain koneen huoltoikkunassa, joka kirjoitetaan muodossa `HH:MM-HH:MM` UTC-aikana (se voi ylittää keskiyön). Kone, jolla ei ole huoltoikkunaa, ei koskaan suorita niitä itsestään.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` suorittaa käsin ne korjaukset, jotka muuten tehdään vain huoltoikkunassa.

## Säilön korjaaminen

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Komento suorittaa Rediaccfilessa määritellyt `repair()`-funktiot ([Palvelut](/fi/docs/services)) samoilla luokilla. `repair()`, jolla ei ole luokkamäärittelyä, on `operator-only` ja suoritetaan vain erillisen kysymyksen jälkeen tai valitsimella `--yes`. Kunto tarkistetaan sen jälkeen uudelleen, ja paluukoodi määräytyy lopullisen tason mukaan: `0` kunnossa tai ei tarkistusta, `1` varoitus, `2` virhe tai epäonnistunut korjaus.

## ACME-haasteiden törmäykset

Kun DNS:n jokerimerkkitietue on CNAME, jokainen `_acme-challenge.<host>`-nimi seuraa sitä, joten varmenteiden uusimiset törmäävät. Korjaus lisää jokaiseen törmäävään nimeen TXT-tietueen, jonka arvo on `rediacc-acme-anchor`, välityspalvelimen Cloudflare-tunnuksella ja käynnistää sitten välityspalvelimen uudelleen. Olemassa olevia tietueita ei koskaan muuteta. Korjaus suoritetaan myös `rdc machine infra push` -komennon aikana.

Jos delegointi on tarkoituksellinen, esimerkiksi `_acme-challenge.mail.example.com` osoittaa toiselle vyöhykkeelle, lisää varmenteen nimi välityspalvelimen `config.env`-tiedoston kohtaan `ACME_DELEGATED_NAMES`. Luetteloituja nimiä ei koskaan ankkuroida eikä raportoida. Ilman toimivaa Cloudflare-tunnusta delegointi jättää havainnon luokkaan `operator-only`. Kun tarkistus ei pysty selvittämään nimeä, se raportoi varoituksena `acme.challenge.unknown`.

## Aiheeseen liittyvää

- [Valvonta](/fi/docs/monitoring)
- [Palvelut](/fi/docs/services)
- [Säilöt](/fi/docs/repositories)
