---
title: "Varmuuskopioiden todentaminen ja korjaaminen"
description: "Tarkista, että tilannevedokset voi palauttaa, todista, että levyavain toimii, korjaa vaurioituneet lohkot, pelasta loput ja lue vikahälytykset."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: fi
sourceHash: "c85e91efbd4a61a6"
---

# Varmuuskopioiden todentaminen ja korjaaminen

Lähetetty tilannevedos ei vielä ole palautettava tilannevedos. Jokaisella tilannevedoksella on todennustila, jota alla olevat tarkistukset muuttavat.

| Tila | Asettaja | Todistaa |
|-------|--------|--------|
| `unverified` | Jokainen uusi tilannevedos | Ei vielä mitään |
| `verified` | Ajon jälkeinen pistokoe, `--deep` tai puhdas `--store`-läpikäynti | Ankkurin tai tallennettujen lohkojen tiivisteet täsmäävät |
| `proven` | `rdc backup check` tai `--restore-test` | Levyavain avaa oikeaa sisältöä |
| `failed` | Mikä tahansa ongelman löytänyt tarkistus | Ei voi luottaa |

`failed`-tilannevedos pysyy epäonnistuneena, kunnes samat tiedot lukenut tarkistus menee läpi. Säilytyssääntö pitää myös jokaisen virran uusimman `verified`- ja uusimman `proven`-tilannevedoksen, ja kummankin poistaminen hylätään.

## Aja tarkistus

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` laskee jokaisen solun tiivisteen uudelleen koneella.
- `--store`-valitsimella palvelin laskee jokaisen tallennetun lohkon tiivisteen uudelleen ja nimeää puuttuvat ja vioittuneet lohkot. Tarkistus kattaa säilön haaraumineen ja sen kopiot muilla koneilla, koska niillä on yhteisiä lohkoja.
- `--restore-test` palauttaa ankkurin tilannevedoksen varastosta tilapäisellä nimellä, vertaa sitä ja poistaa kopion. `--restore-to <machine>` ajaa testin muualla, jos lähteessä ei ole vapaata tilaa.
- `rdc backup check` ottaa kyseisen säilön uusimman tilannevedoksen, joka on tehty säilön omalla koneella, avaa tilannevedoksen tiedostoluettelon levyavaimella ja palauttaa yhden tiedoston tilapäishakemistoon. Tarkista haarauma muodossa `name:tag`. `--path <file>` valitsee tiedoston. Tilannevedos, jolla ei ole tallennettua luetteloa, ei saa tilaa `proven`.

Kolmea ensimmäistä ei voi yhdistää. Ajastetuissa yksiköissä ei ole levyavainta, joten `check` ja `--restore-test` ajetaan CLI:stä. Sopiva rytmi on `check` kerran kuukaudessa ja `--restore-test` neljännesvuosittain.

## Ajastettu todentaminen

`rdc backup schedule` lisää jokaisen ajon jälkeen satunnaisten solujen pistokokeen sekä päivittäisen ajastimen, joka todentaa yhden säilön kokonaan ajoa kohti ja käy ne kaikki vuorollaan läpi. Strategian `verify`-lohko säätää tätä.

## Todista palautus jokaisella koneella

Konetta ei ole varmuuskopioitu, ennen kuin sen tiedot on kerran myös palautettu varmuuskopiosta.

1. Aja `rdc backup snapshot my-app`.
2. Varmista tulos komennolla `rdc backup manifests my-app -o json`.
3. Aja `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Vertaa kopiota ja aja sitten `rdc repo delete my-app-drill --yes`.

Käytössä olevaan säilöön ei kosketa. Pidä mahdollinen vanha varmuuskopiointijärjestely käynnissä, kunnes tämä on mennyt läpi.

## Korjaa ja pelasta

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair`-komennolla palvelin lukee jokaisen vaurioituneen objektin uudelleen ja poistaa sen vain, jos se on yhä viallinen. Sitten solu lähetetään uudelleen koneen ankkurista. Komento kieltäytyy, kun jokin varmuuskopiointi pitää sukulinjaa varattuna, merkitsee vaikutuksen piirissä olevat tilannevedokset tilaan `failed` ja päättyy nollasta poikkeavaan koodiin, jos ankkurista puuttuu lohko. `--dry-run` ei muuta mitään.

`--salvage` on tarkoitettu tilannevedoksille, joita ei voi korjata. Se palauttaa vain uudella nimellä, kirjoittaa vialliset solut aukkoina, luettelee ne tavualueittain ja päättyy nollasta poikkeavaan koodiin tilalla `restored-damaged`. Aukko säilön salausotsakkeessa tekee levykuvasta avauskelvottoman, mutta yksittäisen tiedoston, joka ei osu vialliseen soluun, voi yhä palauttaa valitsimella `--path`.

## Luetteloiden avaimet

Tilannevedosten luettelot sinetöidään julkiselle avaimelle, jonka CLI asentaa, kun ajastus otetaan käyttöön. `rdc backup toc-key sync my-app --dry-run` tarkistaa sen, ja `--replace` vaihtaa poikkeavan avaimen. Tilannevedos, jolla ei ole luetteloa, palautuu silti kokonaisena.

## Vikahälytykset

Epäonnistunut tilannevedos tai todentaminen, tai virta, joka lakkaa raportoimasta, saapuu tilille yhtenä päivittäisenä koostesähköpostina jatkuvaa tilausta kohti. Sitä ohjaa portaalin Ilmoitusasetukset-sivun asetus Varmuuskopioiden kunto. `rdc machine health` näyttää epäonnistuneen todentamisen ja päättyy nollasta poikkeavaan koodiin. Tavoitteet lisäävät omat hälytyksensä, katso [Kriittisen tason varmuuskopiot](/fi/docs/backup-restore-critical).

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Varmuuskopioiden tilannevedokset](/fi/docs/backup-restore-snapshots)
