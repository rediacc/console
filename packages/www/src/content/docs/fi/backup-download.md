---
title: "Varmuuskopion lataaminen"
description: "Kopioi säilön salattu levykuva paikalliseen hakemistoon tai ulkoiselle asemalle, säilytä yksi tiedosto tilannevedosta kohden tai rakenna levykuva varmuuskopiovarastosta ilman konetta."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: fi
sourceHash: "081d4435f059ca03"
---

# Varmuuskopion lataaminen

`rdc backup download` säilyttää kopion säilön salatusta levykuvasta paikallisessa hakemistossa tai ulkoisella asemalla. Kopio on samaa salatekstiä kuin koneella, ja sen avaava levyavain pysyy konfiguraatiossa. Siksi levyavain pidetään turvassa liittämällä konfiguraatio [konfiguraatiovarastoon](/fi/docs/config-storage). Ilman levyavainta levykuvaa ei voi avata.

## Lataaminen koneelta

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Liitä asema. Arvon `--to` täytyy olla olemassa oleva hakemisto, johon voi kirjoittaa. Sitä ei koskaan luoda.
2. Suorita komento. Jokainen ajo ottaa säilöstä väliaikaisen tilannevedoksen, lähettää erot rsync-ohjelmalla ja vertaa sha256-tarkistussummaa koneen tilannevedokseen.
3. Levykuva löytyy polusta `<machine>/<name>.<tag>.<time>.img`, ja sen vieressä on `.state.json`-tiedosto.

Jokainen ajo kirjoittaa oman tiedostonsa, joten aiemmat kopiot säilyvät. Säästät siirtoa ja tilaa lisäämällä valitsimen `--update`: ajo muuttaa silloin uusimman aiemman kopion uudeksi tilannevedokseksi rsync-erojen avulla, ja kohteeseen tarvitaan tilaa yhdelle kopiolle, ei kahdelle. Vanhempaa kopiota ei sen jälkeen enää ole, ja tuloste mainitsee kummankin tilannevedoksen. `--update <file>` valitsee jonkin muun kopion. Vapaa tila tarkistetaan ensin.

Hyödyllisiä valitsimia: `--all -m <machine>` kopioi koneen jokaisen alkuperäisen säilön (`--include-forks` lisää haaraumat), `--bwlimit <rate>` rajoittaa kaistanleveyttä (`100Mbps`, `12.5M`), `--checkpoint` jäädyttää säilön ensin, `--retries <n>` asettaa uudelleenyritysten määrän verkkovirheen jälkeen (oletus 3), `--skip-verify` ohittaa sha256-vertailun ja `--skip-space-check` antaa varoituksen eikä kieltäydy, kun vapaa tila ei ehkä riitä.

### Keskeytyneet ajot

Tilatiedostoon kirjataan `status`, joka on `incomplete` (ei käyttökelpoinen), kunnes ajo on todennettu. Keskeytyksen jälkeen suorita sama komento uudelleen. Vain erot lähetetään, ja komento päättyy paluukoodiin 0, kun tila on `complete`.

### Vaatimukset ja asemat

Siirto vaatii paikallisesti rsync-version 3.1.3 tai uudemman, eikä SFTP:tä käytetä varamenetelmänä. Suorita macOS:ssä `brew install rsync`, koska mukana tuleva openrsync ei pysty siirtoon. Asenna Windowsissa MSYS2 ja rsync tai käytä työpöytäsovellusta. FAT32 ei voi sisältää yli 4 GiB:n tiedostoa, ja ajo hylätään. exFAT ilman harvojen tiedostojen tukea tallentaa koko näennäisen koon.

## Lataaminen varmuuskopiovarastosta

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` rakentaa levykuvan uudelleen lohkovarastosta ilman yhtäkään konetta. Se ottaa tasan yhden säilön nimen eikä mitään edellä mainituista koneelta lataamisen valitsimista, koska varastosta haettaessa jokainen lohko todennetaan ja haku jatkuu itsestään.

- **Tunnus.** `REDIACC_TOKEN` tarvitsee käyttöalueet `backup:read` ja `backup:restore`. CLI-kirjautuminen ei koskaan sisällä aluetta `backup:restore`, joten luo tunnus portaalin Tunnukset-sivulla tiimille organisaation omistajana tai ylläpitäjänä.
- **Tilannevedos.** Haetaan nimetyn säilön uusin. Haaraumalla on omat tilannevedoksensa, joten anna sen nimi muodossa `name:tag`. `--at <time|snapshot>` valitsee toisen, ja `--from <storeId>` lukee yhdestä nimetystä [varastosta](/fi/docs/backup-destinations).
- **Skripti.** Kun säilön varmuuskopioita tulee kahdelta koneelta eikä `rdc` voi päätellä, kumpaa tarkoitetaan, skriptin komento hylätään. Nimeä kone kerran muodossa `mail@<machine>`, niin sama komento toimii joka yö. Jos kone ei ole konfiguraatiossa, hylkäysilmoitus tulostaa koodin, jota käytetään koneen nimen sijasta.
- **Jatkaminen.** Keskeytynyt haku säilyttää osittaisen kopion, ja sama komento jatkaa siitä.

Levykuva kirjoitetaan tiedostoon `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` on tilannevedoksen UTC-aika ja lyhyt tunniste, joten jokainen tilannevedos saa oman tiedostonsa, eikä yksi lataus koskaan muuta toista. Muualla kuin Linuxissa levykuva pysyy salattuna eikä sitä voi avata paikallisesti, joten lähetä se Linux-koneelle komennolla `rdc backup upload`.

Säästät siirtoa ja tilaa valitsimella `--update <file>`, joka muuttaa samassa hakemistossa olevan vanhemman levykuvan haettavaksi tilannevedokseksi. Vanhempaa levykuvaa ei sen jälkeen enää ole, ja tuloste mainitsee kummankin tilannevedoksen.

## Kopion lähettäminen takaisin

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` lähettää ladatun levykuvan koneelle ja rekisteröi sen uudeksi säilöksi. Siirto jatkuu keskeytyksen jälkeen, ja kone tarkistaa sha256-summan ja varmistaa ennen paikalleen asettamista, että levykuva on kelvollinen salattu säilö. Levyavain saadaan levykuvan vieressä olevasta tilatiedostosta, tai jos tiedosto on kadonnut, `--from-repo <name>` nimeää säilön, jolta se saadaan. Muut valitsimet: `--as <name>` nimeää säilön, `--datastore <name>` valitsee tietovaraston, `--up` käynnistää säilön, `--bwlimit` ja `--retries` toimivat kuten latauksessa ja `--skip-verify` ohittaa sha256-vertailun.

Lähetetty levykuva on asiakkaan omaa tietoa, joka palaa takaisin. Sen ensimmäinen lisenssi ei koskaan jää odottamaan koneiden määrän takia, vaikka säilö käynnistettäisiin vasta päiviä myöhemmin tai toiselta tietokoneelta samalla konfiguraatiolla. Jos tili ei tunne säilöä, josta levykuva kopioitiin, lisenssi lasketaan uudeksi työksi, ja `rdc` kertoo tämän ennen siirtoa. Jos vanhempi `rdc` muuttaa konfiguraatiota ennen tuota ensimmäistä lisenssiä, alkuperätieto häviää ja lisenssi lasketaan uudeksi työksi: päivitä siis ensin jokainen konfiguraatiota käyttävä `rdc`.

## Siirrosta jääneet tilannevedokset

Väkisin lopetettu siirto voi jättää tilannevedoksensa jälkeensä. `rdc machine prune <machine>` poistaa sen (`--dry-run` näyttää ensin luettelon).

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Kopiointi koneelta koneelle](/fi/docs/backup-restore-machine-copy)
- [Siivous](/fi/docs/pruning)
