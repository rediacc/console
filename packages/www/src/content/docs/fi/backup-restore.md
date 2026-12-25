---
title: "Varmuuskopiointi ja palautus"
description: "Ota salatuista säilöistä tilannevedoksia lohkotallennukseen, johon lähetetään vain muuttuneet solut ja josta jokainen tilannevedos palautetaan suoraan, tai säilytä kopio toisella koneella."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: fi
sourceHash: "0d2da61a5cca09fd"
---

# Varmuuskopiointi ja palautus

Rediacc varmuuskopioi salatut säilöt ja palauttaa ne samalle tai toiselle koneelle. Koneelta lähtee vain salattua dataa, ja palautukseen tarvitaan säilön levyavain konfiguraatiosta.

Käytettävissä on kaksi toisistaan riippumatonta tapaa. Yhdellä tavalla varmuuskopioitua säilöä ei ole varmuuskopioitu toisella tavalla.

| Tapa | Komento | Käyttö |
|------|---------|-----|
| Tilannevedokset lohkotallennukseen | `rdc backup snapshot` | Historia, johon voi palata. Ensisijainen tapa |
| Kopio toisella koneella | `rdc repo push`, `rdc repo pull` | Nykyinen tila omassa hallinnassa olevalla laitteistolla. Pilvitiliä ei tarvita |

## Ota tilannevedos

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Ensimmäinen ajo lähettää jokaisen kirjoitetun solun. Myöhemmät ajot lähettävät vain solut, joita varastossa ei vielä ole, ja jokainen tilannevedos palautetaan suoraan, ilman inkrementaalisten varmuuskopioiden ketjua. Tilannevedokset vaativat tilipalvelimen, johon kone saa yhteyden, ja lisensoidun säilön. Ilman niitä komento hylätään, myös valitsimella `--dry-run`. Katso [Tilannevedokset](/fi/docs/backup-restore-snapshots).

## Palauta

`rdc backup restore` muuttaa varmuuskopion toimivaksi säilöksi. Komento on sama lohkotallennukselle ja kopiolle, jonka push-komento on jättänyt koneelle.

**Palautuksen ensimmäinen sääntö:** älä koskaan työskentele asiakkaan ainoalla kopiolla. Tee ensin kopio ja palauta uuteen paikkaan.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Luettele tilannevedosten kokonaiset tunnisteet komennolla `rdc backup manifests my-app -o json`; taulukossa näkyy lyhyt muoto. Luettelossa ovat myös säilön haaraumien tilannevedokset ja säilöstä sen aiemmilla koneilla tehdyt tilannevedokset, kukin säilönsä ja koneensa kanssa.
2. Valitse ajanhetki valitsimella `--at`, joka hyväksyy tilannevedoksen tunnisteen tai RFC 3339 -muotoisen ajan. Jos annat ajan, käytetään uusinta tilannevedosta, joka tästä säilöstä on otettu tällä koneella kyseisenä hetkenä tai sitä ennen. Jos aiempaa tilannevedosta ei ole, aika hylätään. Ennen kuin palautus lukee mitään, se kertoo, mistä säilöstä, miltä koneelta ja miltä ajalta tilannevedos on. Jos tilannevedos on toisesta säilöstä, esimerkiksi haaraumasta, palautus kysyy ensin, ja ilman päätettä se pysähtyy.
3. Nimeä tulos valitsimella `--as`. Uudella nimellä tehty palautus ei korvaa mitään, ja jo olemassa oleva nimi hylätään.
4. Lisää `--up`, jos haluat ottaa säilön käyttöön siirron jälkeen.

Ennen kuin mitään siirretään paikalleen, palautus kokeilee avata kootun levykuvan konfiguraation levyavaimella. Jos se ei onnistu, mitään ei siirretä paikalleen, ja ladatut tiedot jäävät odottamaan uutta yritystä. `--allow-unopenable` siirtää paikalleen myös levykuvan, joka on ajalta ennen levyavaimen vaihtoa.

Rediacciin tallennetut salaisuudet eivät palaudu palautuksen mukana: jätä `--up` pois, aseta salaisuudet uudelleen komennolla `rdc repo secret set <repo> --key <KEY> --value - --current ""` ja käynnistä sitten säilö komennolla `rdc repo up <repo>`. Katso [Säilön salaisuudet](/fi/docs/repositories-secrets).

| Valitsin | Vaikutus |
|------|--------|
| `--from <storeId>` | Lukee yhtä nimettyä varastoa ilman varavaihtoehtoa. Katso [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations) |
| `--any-stream` | Valitsimen `--at` kanssa: luettelee myös haaraumien ja muiden koneiden varmuuskopiot ja kysyy, mitä niistä käytetään. Ilman päätettä komento tulostaa luettelon ja pysähtyy, ja tilannevedoksen tunnisteen kanssa valitsin vahvistaa, että tarkoitat toista säilöä |
| `--path <file-or-dir>` | Palauttaa vain kyseisen polun, valitsimen `--at` kanssa |
| `--to <dir>` | Valitsimen `--path` kanssa: mihin polku sijoitetaan |
| `--no-seed` | Noutaa jokaisen lohkon varastosta, mikä osoittaa, että varasto on luettavissa |
| `--salvage` | Jatkaa kadonneiden lohkojen ohi, valitsimen `--as` kanssa. Katso [Varmuuskopioiden todentaminen ja korjaaminen](/fi/docs/backup-restore-verify) |

Uudelle koneelle levyavaimen palauttaa [konfiguraatiovarasto](/fi/docs/config-storage).

Varmuuskopio avautuu vain säilönsä levyavaimella, eikä tilillä ole sitä koskaan luettavassa muodossa. Levyavain on sen työaseman konfiguraatiossa, jolla säilö luotiin.

- **Konfiguraatiovaraston kanssa.** Suorita `rdc auth login` ja sitten `rdc vault enable`, lisää uusi kone ja palauta. Avausavain tai palautuskoodi avaa varaston.
- **Ilman sitä.** Kopioi vanhan työaseman konfiguraatiotiedosto tai sen varmuuskopio konfiguraatiohakemistoon ja ilmoita sen nimi valitsimella `--config <name>`. Kun tiedostosta ei ole jäljellä yhtään kopiota, kukaan ei voi avata varmuuskopioita. `rdc vault enable` estää tämän, jos se on suoritettu ennen menetystä.

## Säilytys

Palvelin poistaa vanhoja tilannevedoksia säilön sukulinjan säilytyskäytännön mukaan. Määritä käytäntö komennolla `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Säännöt, esikatselut ja viivästetty poisto kuvataan sivulla [Säilytys ja tallennustila](/fi/docs/backup-restore-retention).

## Rediaccin varmuuskopiotila

Portaalin Tallennustila-sivu osoitteessa `/account/backup-storage` näyttää, paljonko paketin varmuuskopiotilasta on käytössä ja mitkä säilöt sitä käyttävät. Koneella, jolla on maksuton lisenssi, ei ole Rediaccin varmuuskopiotilaa. Kun tila ylittyy, olemassa olevat varmuuskopiot säilyvät, mutta uudet lähetykset estetään, kunnes käyttö pienenee tai paketti vaihtuu laajempaan.

## Tässä osiossa

- [Tilannevedokset](/fi/docs/backup-restore-snapshots): toiminta, kustannukset ja rajat.
- [Kylmät tilannevedokset](/fi/docs/backup-restore-cold): sovelluksen kannalta eheät ajot.
- [Kopiointi koneelta koneelle](/fi/docs/backup-restore-machine-copy): push, pull ja siirto.
- [Säilytys ja tallennustila](/fi/docs/backup-restore-retention): käytäntö, viivästetty poisto, käyttö.
- [Varmuuskopioiden todentaminen ja korjaaminen](/fi/docs/backup-restore-verify): portaittainen todentaminen, levyavaimen tarkistus, pelastaminen.
- [Kriittisen tason varmuuskopiot](/fi/docs/backup-restore-critical): tavoitteet, koukut, solukoko.
- [Ajastetut varmuuskopiot](/fi/docs/backup-restore-schedules): strategiat ja ajastimet.

## Aiheeseen liittyvää

- [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations)
- [Varmuuskopion lataaminen](/fi/docs/backup-download)
- [Siivous](/fi/docs/pruning)
