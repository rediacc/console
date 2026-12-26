---
title: "Säilön resurssirajat"
description: "Rajoita säilön muistia, suoritinta, levyn I/O:ta ja prosessien määrää ja anna sille RAM-taltio."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: fi
sourceHash: "80b5e823cf4a4121"
---

# Säilön resurssirajat

Säilöllä ei oletuksena ole muisti-, suoritin- eikä I/O-rajaa, joten yksi kuormitettu säilö voi viedä resursseja isäntäkoneelta ja sen kaikilta muilta säilöiltä. Raja rajoittaa säilöä kokonaisuutena: sen kontteja, sen Rediaccfile-tiedoston funktioita `up()` ja `down()` sekä sen RAM-taltiota.

## Rajojen asettaminen

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Valitsin | Merkitys |
|---|---|
| `--memory-max` | Muistin yläraja (`10G`). Kun raja täyttyy, yksi säilön konteista lopetetaan muistin loppumisen takia (OOM). Säilön ulkopuolelta ei lopeteta mitään |
| `--memory-high` | Hidastusraja ylärajan alapuolella; sen ylittyessä muistia vapautetaan voimakkaammin |
| `--cpu-max` | Suoritinraja ytiminä (`4`, `2.5`) tai prosentteina (`250%`) |
| `--io-max` | Levyn raja: yksi tai useampi näistä: `rbps=`, `wbps=` (tavua sekunnissa), `riops=`, `wiops=` (toimintoa sekunnissa) |
| `--pids-max` | Prosessien yläraja |
| `--ram-volume` | RAM-taltion koko (katso alla) |
| `--clear-limits` | Poistaa kaikki rajat ja RAM-taltion |
| `--force` | Sallii muistirajan, joka on säilön nykyistä käyttöä pienempi |

- Arvo `max` poistaa yksittäisen rajan, esimerkiksi `--memory-max max` tai `--io-max wbps=max`.
- Muutos koskee käynnissä olevaa säilöä ilman uudelleenkäynnistystä.
- Kun raja saavutetaan, vain suurimman prosessin sisältävä kontti lopetetaan. Muut kontit ja kaikki muut säilöt jatkavat toimintaansa.
- `rdc machine status` näyttää muistin käytön rajaan verrattuna, OOM-lopetukset ja RAM-taltion sekä nimeää jokaisen säilön, jolta puuttuu muistiraja.

## Kuka voi muuttaa rajoja

Säilön kontit, Rediaccfile ja pääteistunnot eivät voi lukea eivätkä muuttaa sen rajoja. Tekoälyagentti, joka muuttaa alkuperäisen säilön (grand) rajoja, tarvitsee muuttujan `REDIACC_ALLOW_GRAND_REPO`, kuten polun valtuutuksessa. Haarauma ei tarvitse mitään.

Haarauma perii emosäilönsä rajat ja RAM-taltion, joten rajoitetun säilön haarauma ei koskaan toimi rajoittamattomana.

## RAM-taltio

`--ram-volume 8G` antaa säilölle RAM-levyn hakemistoon `.ram` sen liitoksen sisällä. Kontit liittävät siinä olevan polun kuten minkä tahansa säilön polun, esimerkiksi `./.ram/data:/var/lib/data`.

Sen muistisivut lasketaan muistirajaan, joten rajan on pysyttävä vähintään 1 Gt taltion kokoa suurempana. `--memory-max 10G --ram-volume 8G` hyväksytään, ja `--memory-max 8G --ram-volume 8G` hylätään.

| Tapahtuma | Mitä menetetään |
|---|---|
| `repo down --unmount`, suunniteltu uudelleenkäynnistys | Kaikki, mitä `down()` ei tallenna |
| Kaatuminen, sähkökatko, suunnittelematon uudelleenkäynnistys | Kaikki viimeisimmän `down()`-ajon jälkeen |
| Varmuuskopio tai haarauma | Taltio ei ole osa levykuvaa. Haarauman `up()` palauttaa tiedot emon viimeisimmästä tallennuksesta |

Kun taltio on liitettynä, `up()` ja `down()` saavat muuttujan `REDIACC_RAM_DIR`. Toimintamalli: palauta funktiossa `up()` tallennetut tiedot hakemistoon `$REDIACC_RAM_DIR` vain, kun `$REDIACC_RAM_DIR/.restored` puuttuu, ja luo sitten kyseinen merkkitiedosto. Pysäytä funktiossa `down()` palvelut ja kopioi sitten tiedot säilössä olevaan tallennushakemistoon.

## Haarauman lähtevä liikenne

`--egress <policy>` määrittää, mihin haarauma saa olla verkossa yhteydessä: `none`, `registry`, `open` tai pilkuilla erotettu isäntäluettelo. `--egress-shells bound|exempt` valitsee, koskeeko sama käytäntö pääte- ja VS Code -komentotulkkeja.

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories)
- [Tallennustila ja mitoitus](/fi/docs/repositories-storage)
- [Palvelut](/fi/docs/services)
