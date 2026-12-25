---
title: "Varmuuskopioiden tilannevedokset"
description: "Miten lohkotallennuksen tilannevedokset toimivat, paljonko ne kuluttavat kiintiötä ja mitä ne eivät lupaa."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: fi
sourceHash: "0d7c86a79b40bf93"
---

# Varmuuskopioiden tilannevedokset

Tilannevedos on säilön täydellinen, salattu kopio tietyltä ajanhetkeltä. Dataa, joka varmuuskopiovarastossa jo on, ei koskaan lähetetä kahdesti. Alla olevat ominaisuudet seuraavat tästä.

## Ominaisuudet

- **Vain muutokset maksavat.** Ensimmäinen ajo lähettää kaiken kirjoitetun datan. Myöhemmät ajot lähettävät vain muuttuneen datan, jota varastossa ei vielä ole.
- **Identtinen data tallennetaan kerran.** Tilannevedokset jakavat muuttumattoman datansa, samoin säilö ja sen [haaraumat](/fi/docs/tutorial-forking).
- **Palautus ei hidastu iän myötä.** Jokainen tilannevedos palautetaan suoraan, ilman inkrementaalisten varmuuskopioiden ketjun läpikäyntiä. Tila, johon ei ole koskaan kirjoitettu, pysyy tyhjänä, joten palautus vie levytilaa vain datan verran.
- **Jokainen tilannevedos on itsenäinen.** Täyttä varmuuskopiota ei tarvitse säilyttää, eikä rikkoutunut inkrementaalinen varmuuskopio mitätöi myöhempiä.
- **Todentaminen tarkistaa jokaisen tallennetun osan sen tarkistussummaa vasten.** Katso [Varmuuskopioiden todentaminen ja korjaaminen](/fi/docs/backup-restore-verify).
- **Keskeytynyt ajo jatkuu.** Perille jo päätynyttä dataa ei lähetetä uudelleen.

## Komennot

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Valitsin | Vaikutus |
|--------|--------|
| `--dry-run` | Vain suunnitelma. Vaatii silti lisenssin ja tilipalvelimen |
| `--cold` | Pysäyttää kontit jäädytyksen ajaksi. Katso [Kylmät tilannevedokset](/fi/docs/backup-restore-cold). Ei voi yhdistää valitsimeen `--dry-run` |
| `--reseed` | Ei luota paikalliseen ankkuriin, vaan lähettää koko inventaarion. Kuluttaa kiintiötä uudelleen |
| `--accept-identity-change` | Ottaa levykuvan uudeksi lähtötasoksi, kun säilön salausidentiteetti muuttuu tai säilö pienenee. Ajastettu ajo ei koskaan käytä tätä |
| `--bwlimit <rate>` | Lähetysnopeuden yläraja, oletuksena rajoittamaton |
| `--read-bwlimit <rate>` | Yläraja levykuvan lukemiselle levyltä (oletus `50M`, `0` = rajoittamaton) |
| `--parallelism <n>` | Yhtä aikaa lähetettävien lohkojen määrä (oletus 4) |
| `--hash-parallelism <n>` | Tiivisteitä laskevien työprosessien määrä (oletus 1, `0` = yksi suoritinta kohti, enintään 16) |
| `--cpu-limit <percent>` | Suoritinkäytön yläraja, 1-100 (oletus 50) |

## Kustannukset

Kiintiöön lasketaan fyysisesti tallennetut yksilölliset tavut kaksoiskappaleiden poiston jälkeen, joten kolmekymmentä tilannevedosta hitaasti muuttuvasta säilöstä kuluttaa lähes saman verran kuin yksi. `rdc backup usage` näyttää tallennetut tavut kiintiöön verrattuna. Pakettien sisältämät määrät ovat [hinnastosivulla](/fi/pricing). Koneella, jolla on maksuton lisenssi, ei ole Rediaccin varmuuskopiotilaa. Varmuuskopiointikomennot hylätään, ja viesti kehottaa päivittämään laajempaan pakettiin.

## Mitä tilannevedos ei lupaa

- **Yksi säilö kerrallaan.** Kahta toisistaan riippuvaa säilöä ei tallenneta koordinoituna parina.
- **Ei jatkuvaa replikointia.** Viimeisimmän tilannevedoksen jälkeiset kirjoitukset voivat kadota.
- **Ei sertifioitua WORM-tallennusta.** Solut kirjoitetaan vain uusina, koneen valtuutus ei salli poistamista, ja poistaminen tapahtuu palvelimella säilytyskäytännön mukaan. Tämä estää murretun koneen tuhoamasta varmuuskopioitaan, mutta se ei ole vaatimustenmukaisuussertifikaatti.

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations)
- [Säilytys ja tallennustila](/fi/docs/backup-restore-retention)
