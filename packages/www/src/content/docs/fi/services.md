---
title: Palvelut
description: >-
  Ota konttipalvelut käyttöön ja hallitse niitä Rediaccfilellä: käynnistys,
  pysäytys, joukkotoiminnot ja compose-säännöt, joita jokainen palvelu
  noudattaa.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: fi
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Palvelut

Palvelut ovat säilön ajamia kontteja. **Rediaccfile**, säilön sisällä oleva Bash-skripti, määrittää, miten ne käynnistyvät ja pysähtyvät, ja `renet compose`, koneen Rediacc-agentin komento, ajaa ne säilön omalla Docker-daemonilla.

## Rediaccfile

Rediaccfilen nimi on `Rediaccfile` tai `rediaccfile`, ja se sijaitsee säilön juuressa tai ensimmäisen tason alihakemistossa. Piilotetut hakemistot ohitetaan. Tiedosto ladataan komentotulkkiin (source), joten sen funktiot jakavat yhden komentotulkin ja näkevät viedyn ympäristön.

| Funktio | Ajetaan, kun | Virhetilanteessa |
|---|---|---|
| `up()` | Säilö käynnistyy | Juuressa tapahtuva virhe pysäyttää kaiken. Alihakemiston virhe kirjataan lokiin, ja muut jatkavat |
| `down()` | Säilö pysähtyy | Parhaan kyvyn mukaan: jokainen Rediaccfile yritetään ajaa |
| `health()` | Kuntotarkistus ajetaan | Paluukoodi `0` ok, `1` varoitus, `2` virhe, `75` vielä käynnistymässä |
| `repair()` | `rdc repo repair` | Korjaa sen, mitä oma `health()` ilmoitti |

Jokainen funktio on valinnainen. Pienin mahdollinen tiedosto:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Käytä komentoa `renet compose --` eikä `docker compose`: se ottaa isäntäverkon käyttöön, jakaa IP-osoitteet ja lisää välityspalvelimen tarvitsemat labelit, ja pelkkä `docker compose` hylätään. Älä käytä komentoa `sudo docker`: `sudo` pudottaa muuttujan `DOCKER_HOST`, ja Rediacc estää sen.

### Järjestys ja rakenne

`up` ajaa ensin juuren ja sitten alihakemistot A:sta Z:aan. `down` ajaa alihakemistot Z:sta A:han ja sitten juuren. Itsenäiset palveluryhmät saavat kukin oman alihakemistonsa, jossa on oma Rediaccfile ja compose-tiedosto.

### Ympäristö

| Muuttuja | Kuvaus |
|---|---|
| `REDIACC_WORKING_DIR` | Säilön liitospolku |
| `REDIACC_REPOSITORY` | Säilön GUID |
| `REDIACC_NETWORK_ID` | Säilön eristetyn ympäristön tunniste |
| `DOCKER_HOST` | Säilön oma Docker-daemon |
| `{SERVICE}_IP` | Kunkin palvelun osoite, esimerkiksi `POSTGRES_IP` |

Kuntotarkistukset, korjaus, aikakatkaisut ja sammutuksen toiminta on kuvattu sivulla [Rediaccfile-tiedoston elinkaari](/fi/docs/services-lifecycle).

## Käynnistys ja pysäytys

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` liittää säilön tarvittaessa, käynnistää sen Docker-daemonin, luo palvelukartan compose-tiedostoista ja ajaa funktion `up()` jokaisesta Rediaccfilestä. Tuloste luettelee sitten kunkin palvelun välityspalvelinreitit, ja omat verkkotunnukset näkyvät ensisijaisena URL-osoitteena. 

| Valitsin | Koskee | Kuvaus |
|---|---|---|
| `--no-start` | `up` | Liitä ja valmistele ajamatta funktiota `up()` |
| `--no-wait` | `up` | Palaa, kun kontit käynnistyvät. Kuntotarkistukset valmistuvat taustalla |
| `--unmount` | `down` | Pysäytä myös Docker-daemon ja irrota säilö |
| `--skip-router-restart` | molempia | Älä päivitä välityspalvelinreittejä |

Funktion `up()` jälkeen jokaista HTTP-palvelua kokeillaan, kunnes se ottaa yhteyksiä vastaan, jottei ensimmäinen pyyntö saa välityspalvelimen 502-virhettä. Kokeilu luovuttaa 15 sekunnin jälkeen, ja `--no-wait` ohittaa sen.

## Joukkotoiminnot

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` pysäyttää myös haaraumat. `up --all` käynnistää haaraumat vain valitsimella `--include-forks` ja nimeää jokaisen pois jättämänsä sekä komennon, joka käynnistää sen.

| Valitsin | Kuvaus |
|---|---|
| `--include-forks` | Vain `up`: käynnistä myös haaraumat |
| `--dry-run` | Näytä, mitä tapahtuisi |
| `--parallel` | Vain `up`: aja toiminnot rinnakkain |
| `--concurrency <n>` | Vain `up`: samanaikaisten toimintojen enimmäismäärä (oletus 3) |

## Salaisuudet composessa

Älä pidä oikeita tunnistetietoja säilön compose-tiedostoissa tai `.env`-tiedostoissa, koska haaraumat perivät ne. [Säilön salaisuudet](/fi/docs/repositories-secrets) lisätään käyttöönoton yhteydessä, eikä niitä kopioida haaraumiin.

## Aiheeseen liittyvää

- [Rediaccfile-tiedoston elinkaari](/fi/docs/services-lifecycle): kuntotarkistukset, korjaus, aikakatkaisut
- [Oikeudet ja capabilityt](/fi/docs/services-privileges)
- [Palvelujen verkko](/fi/docs/services-networking)
- [Automaattikäynnistys koneen käynnistyessä](/fi/docs/services-autostart)
- [Verkko](/fi/docs/networking) sekä [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent)
