---
title: "Siirto-opas"
description: "Siirrä olemassa oleva projekti tiedostoineen, Docker-palveluineen ja tietokantoineen salattuun Rediacc-säilöön."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: fi
sourceHash: "4501bb7c04b05623"
---

# Siirto-opas

Olemassa oleva projekti, olipa se perinteisellä palvelimella tai kehityskoneella, siirretään salattuun säilöön kuudessa vaiheessa: luo säilö, lähetä tiedostot, korjaa omistajuus, lisää Rediaccfile, mukauta compose-tiedosto ja käynnistä palvelut. Ennakkoehtoina ovat asennettu [rdc CLI](/fi/docs/installation) ja kone, jolle on tehty [koneen käyttöönotto](/fi/docs/setup).

Säilöön tulevat sovellus ja sen tiedot. Lähdepalvelimen käyttöjärjestelmää ei siirretä.

## Tarkista sovellus ensin

`rdc repo import-check` tarkistaa sovelluksen siellä, missä se toimii nyt, ja valmistelee sen siirron. Se vain lukee: se ei muuta lähteessä mitään, ei asenna sinne mitään eikä aja yhtään tulostamistaan vaiheista.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Lähde on Linux-kone, joka hyväksyy konfiguraation SSH-avaimen. Komentoa `rdc machine setup` ei tarvitse ajaa sille. Ilman valitsinta `-m` komento tarkistaa sen tietokoneen, jolla se ajetaan, ja `--path <dir>` tarkistaa lähdekoodipuun.

Raportin alussa on jokaisesta sovelluksesta yksi rivi, jolla on sovelluksen arvio:

| Arvio | Merkitys |
|---------|---------|
| ready | Säilö hyväksyy compose-tiedoston sellaisenaan |
| needs changes | Säilö hyväksyy sen lueteltujen muutosten jälkeen |
| needs a container first | Sovellus toimii kontin ulkopuolella, tai sen lähdekoodissa ei ole Dockerfile-tiedostoa |
| cannot be moved as it is | Säilö kieltäytyy jostakin sovelluksen käyttämästä asetuksesta, tai sovellus toimii vain Windowsissa |
| unknown | Jotakin ei voitu lukea, ja raportti kertoo mitä |

Jos arvio on ready tai needs changes, raportissa on lisäksi säilön koko, Rediaccfile-luonnos ja siirron komennot järjestyksessä. Raportti nimeää salaisuudet eikä koskaan näytä niiden arvoja. Lopuksi kerrotaan, mitä ei tarkistettu. Valitsimella `-o json` tekoälyagentti lukee saman raportin.

Tietokantaa ei saa kopioida tiedosto kerrallaan sen kirjoittaessa. Vaiheissa sovellus pysäytetään kopioinnin ajaksi ja käynnistetään sen jälkeen uudelleen.

Windows-konetta ei voi tarkastaa. Komento sanoo sen ja tulostaa sen sijaan tarkistuslistan. Valitsimella `--path` se lukee lähdekoodipuun .NET-projektit ja kertoo, mitkä niistä toimivat Linuxissa.

## 1. Luo säilö

Mitoita se projektille sekä Docker-levykuville ja konttien tiedoille.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Pysäytettyä säilöä voi suurentaa komennolla `rdc repo resize` ja käynnissä olevaa komennolla `rdc repo expand`.

## 2. Lähetä tiedostot

Liitä säilö käynnistämättä palveluja, esikatsele siirto ja lähetä sitten tiedostot.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Myöhempiin synkronointeihin, joiden on vastattava paikallista hakemistoa täsmälleen, lisätään `--mirror`, joka poistaa etätiedostot, joita ei ole paikallisesti. Aja se ensin valitsimella `--dry-run`. Lisää valitsimia on sivulla [Työkalut](/fi/docs/tools).

## 3. Korjaa tiedostojen omistajuus

Lähetetyillä tiedostoilla on paikallisen käyttäjän omistajuus. Säilön tiedostoilla on yksi yhteinen omistaja, joten VS Codella, päätteillä ja työkaluilla on kaikilla samat oikeudet. Tämä komento asettaa sen:

```bash
rdc repo admin ownership my-project
```

Jos Docker-kontteja on olemassa, komento tunnistaa niiden kirjoitettavat tietohakemistot ja ohittaa ne, koska palvelut kuten MariaDB tai Nextcloud omistavat tiedostonsa omilla käyttäjillään.

- Aja se tiedostojen lähettämisen jälkeen.
- Aja se uudelleen ensimmäisen `repo up` -komennon jälkeen, kun tietohakemistot on jätettävä pois. Ennen kuin kontit ovat olleet käynnissä, mitään ei jätetä pois, ja kontit luovat tietonsa uudelleen ensimmäisellä käynnistyksellä.
- `--uid <uid>` valitsee vanhoille tiedostoille toisen omistajan. Käytä uusissa säilöissä oletusarvoa.

## 4. Lisää Rediaccfile

Projektin juuressa oleva `Rediaccfile` määrittää, miten palvelut käynnistetään ja pysäytetään.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Käytä komentoa `renet compose --`, koneen Rediacc-agentin komentoa, älä koskaan komentoa `docker compose` tai `sudo docker`. Kääre lisää isäntäverkon, palvelukohtaiset osoitteet ja palvelujen löytämisen, joihin säilöt nojaavat, ja pelkkä `docker compose` hylätään tarkistuksessa. `sudo` myös pudottaa muuttujan `DOCKER_HOST`, jolloin kontit menevät järjestelmän daemonille. Elinkaaren yksityiskohdat ovat sivulla [Palvelut](/fi/docs/services).

## 5. Mukauta compose-tiedosto

Poista `ports:`-määritykset ja `network_mode` ja yhdistä palvelut nimien avulla. Yksityiskohdat ja esimerkki ennen ja jälkeen ovat sivulla [Compose-tiedostojen siirtäminen](/fi/docs/migration-compose).

## 6. Käynnistä palvelut

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` liittää säilön, käynnistää sen Docker-daemonin ja ajaa Rediaccfile-tiedostojen `up()`-funktion. Jos palvelujen on käynnistyttävä automaattisesti palvelimen uudelleenkäynnistyksen jälkeen, aja `rdc repo admin autostart enable my-project`. Se tallentaa palvelimelle avaimen, joten kuka tahansa, jolla on root-oikeudet, voi liittää säilön. Katso [Automaattikäynnistys koneen käynnistyessä](/fi/docs/services-autostart).

## Tietokannat ja riippuvuudet

Jos projektissa on tietokanta, kuten WordPress ja MariaDB tai API ja Redis, lähetä tiedostot, aja `repo up`, jotta kontit luovat tietohakemistonsa, ja aja sitten omistajuuden korjaus. Tietokanta, jossa on jo tietoja, pysäytetään lähteessä ennen sen tiedostojen kopiointia tai siirretään sen omalla vedostyökalulla. Jätä `node_modules` lähettämättä ja asenna riippuvuudet funktiossa `up()`.

## Vianmääritys

| Oire | Korjaus |
|---------|-----|
| Lähetyksen jälkeen ilmoitus permission denied | Aja `rdc repo admin ownership my-project` |
| Kontti lakkasi toimimasta omistajuuden korjauksen jälkeen | Pysäytä komennolla `rdc repo down`, poista kyseisen kontin tietohakemisto ja aja `rdc repo up`; kontti luo sen uudelleen |
| Kontti ei käynnisty | Lue `rdc repo logs my-project -c <container>` ja varmista, että palvelu käynnistyi komennon `renet compose` kautta |

## Aiheeseen liittyvää

- [Compose-tiedostojen siirtäminen](/fi/docs/migration-compose)
- [Palvelut](/fi/docs/services)
- [Rediaccin säännöt](/fi/docs/rules-of-rediacc)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
