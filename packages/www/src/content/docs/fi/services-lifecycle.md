---
title: "Rediaccfile-tiedoston elinkaari"
description: "Rediaccfile-funktioiden kuntotarkistukset, korjausluokat, aikarajat ja sammutusjärjestys."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: fi
sourceHash: "34c86df1d8a0ed66"
---

# Rediaccfile-tiedoston elinkaari

Funktioiden `up()` ja `down()` lisäksi Rediaccfile voi ilmoittaa säilön kunnon ja korjata sen. Jokaisella funktiolla on aikaraja, ja `down()` saa aina tilaisuuden päättyä ennen kuin kontit pysäytetään. Perusteet ovat sivulla [Palvelut](/fi/docs/services).

## Kunto

`health()` ilmoittaa säilön oman tilan paluukoodillaan: `0` kunnossa, `1` varoitus, `2` virhe, `75` vielä lämpenemässä (varoitus). Se ajetaan komennoissa `rdc repo health` ja `rdc machine health` sekä käyttöönoton kuntoportissa.

- Jokaisen Rediaccfile-tiedoston `health()` ajetaan, ja huonoin taso ratkaisee.
- Jos yksikään säilön Rediaccfile ei määrittele funktiota `health()`, tulos on, ettei tarkistusta ole. Säilöä ei silloin koskaan ilmoiteta kunnossa olevaksi.
- Aikakatkaisu on virhe komennoille `rdc repo health` ja `rdc machine health`. Käyttöönoton kuntoportti tulkitsee sen niin, että säilö lämpenee vielä, ja yrittää uudelleen.

## Korjaus

`repair()` ajetaan komennolla `rdc repo repair` sekä komennolla `rdc machine repair` sellaiselle säilölle, jonka `health()` ei ole kunnossa. Se ajetaan vain, kun sen oman tiedoston `health()` ei ole kunnossa, ja `health()` ajetaan jälkeenpäin uudelleen. Epäonnistunut tai aikakatkaistu `repair()` on virhe. Vielä lämpenevä säilö kannattaa jättää rauhaan.

`repair()` saa muuttujat `REDIACC_HEALTH_LEVEL` (`warning` tai `error`) ja `REDIACC_HEALTH_OUTPUT` (`health()`-tulosteen loppuosa). Kommenttirivi ilmoittaa, kuinka turvallinen funktio on:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Luokka | Kuka ajaa |
|---|---|
| `auto-safe` | `rdc machine repair` ja `rdc repo repair` ajavat sen itsenäisesti |
| `auto-with-backup` | Ajetaan vain valitsimella `--with-backup`, onnistuneen tilannevedoksen jälkeen |
| `operator-only` | Ei koskaan itsestään. `rdc repo repair` kysyy ensin tai hyväksyy valitsimen `--yes`, eikä `rdc machine repair` aja sitä koskaan |

`repair()`, jolla ei ole ilmoitusta, on `operator-only`. `window=only` rajaa ajon koneen huoltoikkunaan (katso [Valvonta](/fi/docs/monitoring#repair)), ellei valitsinta `--window-override` anneta. Jos luokka ilmoitetaan usealla rivillä, rajoittavin ratkaisee.

## Aikarajat

Funktioilla `up()` ja `down()` on kummallakin 10 minuuttia. Rediaccfile voi nostaa rajaa kommenttirivillä:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Avain | Oletus | Yläraja |
|---|---|---|
| `up` | 10 minuuttia | 60 minuuttia |
| `down` | 10 minuuttia | 15 minuuttia |
| `backup` | 30 sekuntia | 300 sekuntia |
| `health` | 30 sekuntia | 300 sekuntia |
| `repair` | 5 minuuttia | 30 minuuttia |

Ohjausrivi vain nostaa rajaa, ja se rajataan ylärajaan, joten säilö ei voi lyhentää `down()`-aikaa niin, että funktio lopetettaisiin kesken. Tuntemattomat avaimet ohitetaan varoituksella. Aikakatkaisussa funktiota pyydetään pysähtymään, ja 10 sekuntia myöhemmin se lopetetaan väkisin.

## Sammutusjärjestys

Säilön kontit eivät pysähdy ennen kuin sen `down()` on päättynyt. Tämä koskee komentoa `rdc repo down --unmount`, komentoa `machine converge`, säilön Docker-palvelun uudelleenkäynnistystä ja isäntäkoneen sammutusta, ja `down()` ajetaan kerran pysäytystä kohti.

- Kun `down()` aikakatkaistaan toiminnossa, joka vaatii sen ajamisen ensin, kuten `repo down --unmount`, kontit jäävät käyntiin. `--force` jatkaa silti.
- Kun `down()` aikakatkaistaan isäntäkoneen sammutuksen tai palvelun uudelleenkäynnistyksen aikana, se lopetetaan väkisin ja pysäytys jatkuu.
- Docker-daemonin tai isäntäkoneen kaatuminen tai sähkökatko ohittaa `down()`-funktion.

## Aiheeseen liittyvää

- [Palvelut](/fi/docs/services)
- [Automaattikäynnistys ja toipuminen](/fi/docs/autostart-recovery)
- [Valvonta](/fi/docs/monitoring)
