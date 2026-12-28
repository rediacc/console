---
title: "Varmuuskopioiden säilytys ja tallennustila"
description: "Määritä, kuinka paljon tilannevedoshistoriaa säilytetään, viivästä tuhoavia pyyntöjä ja tarkastele käytössä olevaa ja odottavaa tallennustilaa."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: fi
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Varmuuskopioiden säilytys ja tallennustila

Palvelin toteuttaa säilytyssäännöt lohkovarastossa, joten asiakaspäässä ei tarvitse siivota. Käytäntö kuuluu säilön sukulinjaan: säilöllä ja sen haaraumilla on yhteinen historia, ja nimelle asetettu käytäntö kattaa koko perheen. Jokainen varmuuskopiovirta (yksi säilö yhdellä koneella) on lisäksi suojattu erikseen, joten säilytyssäännöt eivät koskaan poista virran uusimpia tilannevedoksia tai sen nykyistä ankkuria, eikä historiaansa siivoava haarauma voi kuluttaa toisen virran vähimmäismäärää.

Jos käytäntöä ei ole määritetty, käytössä on palvelimen tai paketin oletus.

## Käytännön määrittäminen

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Lue voimassa oleva käytäntö ja sen lähde komennolla `rdc backup retention my-app`. Ilman nimeä komento luettelee vain erikseen asetetut käytännöt, sovelluksen ja sen haaraumat yhdellä rivillä.
2. Suorita `preview` nähdäksesi, mitä seuraava siivouskierros poistaisi ja kuinka paljon tilaa vapautuisi. Mitään ei poisteta.
3. Suorita `set` vähintään yhdellä säännöllä. `set` korvaa kaikki säännöt, joten anna joka kerta koko käytäntö. `set` ilman sääntöjä hylätään.
4. Suorita `clear` palataksesi oletukseen. Silloin on voimassa oletus, ja se poistaa myös vanhempia varmuuskopioita. Jos viivästetyn tuhoamisen aikaikkuna on käytössä, muutos voi tulla voimaan myöhemmin.

| Sääntö | Säilyttää |
|------|-------|
| `--keep-last <n>` | Viimeisimmät tilannevedokset |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Kunkin jakson uusimman tilannevedoksen, annettu määrä jaksoja |
| `--keep-within <duration>` | Jokaisen tilannevedoksen, joka on tämän ajan sisällä virran uusimmasta, esimerkiksi `24h` |
| `--stream <id>` | Kohdistaa käytännön yhteen virtaan |

Strategia voi sisältää säilöjensä käytännön: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, ja `--retention none` poistaa sen. Käytäntö koskee niitä sovelluksia, jotka strategia itse kattaa. Pelkän haarauman kattava strategia ei aseta käytäntöä, koska haaraumalla on yhteinen historia sovelluksensa kanssa. Samasta syystä sovellukselle asetettu käytäntö poistaa myös sen haaraumien vanhoja varmuuskopioita.

Kun kaksi strategiaa, joilla on eri käytännöt, kattaa saman sovelluksen, kumpaakaan käytäntöä ei lähetetä, ja `rdc backup schedule` nimeää molemmat strategiat. Anna niille sama `--retention`, jätä sovellus pois toisesta tai aseta käytäntö itse sovellukselle komennolla `retention set`. Jo voimassa oleva käytäntö pysyy voimassa siihen asti, ja `rdc backup retention clear my-app` palauttaa oletuksen.

Myös uusimmat tarkistuksen läpäisseet tilannevedokset ovat suojattuja, katso [Varmuuskopioiden todentaminen ja korjaaminen](/fi/docs/backup-restore-verify).

Yksittäisen tilannevedoksen voi poistaa komennolla `rdc backup snapshots delete my-app <snapshot-id>`. Vain sen käyttämät tiedot poistetaan 7 päivää [poistojen viiveen](#delayed-destruction) jälkeen. Haarauman tilannevedoksen poisto sovelluksen nimellä hylätään, joten nimeä haarauma, esimerkiksi `my-app:test`. Kun tilannevedoksen säilö ei ole enää konfiguraatiossa, ihminen poistaa tilannevedoksen päätteessä ja kirjoittaa sen tunnisteen.

## Säilön poistamisen jälkeen

| Poistettu | Sen pilvivarmuuskopiot |
|---------|-------------------|
| Sovellus, kun sen poistaa ihminen, joka hyväksyy poiston pääsyavaimella | Ne säilyvät ennallaan, kunnes on kulunut 7 päivää siitä, kun kone luopuu levystä, tai kunnes [poistojen viive](#delayed-destruction) päättyy, jos se on myöhemmin. Sen jälkeen kunkin virran 3 uusinta säilytetään 90 päivää, ja sitten ne vanhenevat |
| Sovellus, kun sen poistaa skripti tai tekoäly, tai ilman tätä hyväksyntää | Ne säilyvät ja lasketaan paketin kiintiöön, kunnes ihminen poistaa ne |
| Sovellus, komennolla `rdc repo delete my-app --now --purge-backups` | Ne kaikki poistetaan viiveen päättyessä, myös sen haaraumien varmuuskopiot. Vain ihminen voi tehdä tämän. Skriptissä sovellus poistetaan, sen varmuuskopiot säilyvät ja komento päättyy virheeseen, joka näyttää komennon, jolla ihminen poistaa ne |
| Haarauma | Ne säilyvät ja lasketaan paketin kiintiöön, kunnes ihminen poistaa ne tai sovelluksen säilytyskäytäntö poistaa ne |

Kone säilyttää sovelluksen levyn vähintään 7 päivää, tai ei lainkaan valitsimella `--now`.

Poistetun haarauman tilannevedokset säilytetään yhdessä sen sovelluksen tilannevedosten kanssa. Ihminen poistaa ne yksi kerrallaan, kuten edellä. `rdc backup purge my-app` poistaa ne kaikki kerralla yhdessä sovelluksen kaikkien varmuuskopioiden kanssa, kun poistojen viive päättyy.

### Sovellus on jo poistettu

Valitsimella `--now` tehdyn poiston jälkeen `rdc backup purge my-app` toimii edelleen. Minkä tahansa muun poiston jälkeen sovelluksen nimi ei ole enää konfiguraatiossa, joten sen varmuuskopiot poistetaan sen tunnisteella:

```bash
rdc backup purge --lineage <id>
```

1. Ota tunnisteen sisältävä komento poiston tulosteesta tai suorita `rdc backup purge my-app`, joka nimeää sen. Myös `rdc backup usage` luettelee tunnisteet.
2. Kirjoita tunniste vielä kerran, kun komento pyytää sitä.
3. Jos haluat perua poiston ennen viiveen päättymistä, suorita sama komento valitsimella `--cancel`.

Kun sovelluksen haaraumia on vielä konfiguraatiossa, myös niiden varmuuskopiot poistetaan, ja sen voi tehdä vain ihminen päätteessä. Ilman varmuuskopioitaankin sovelluksen voi yhä palauttaa komennolla `rdc repo undelete`, kun sen kone säilyttää levyn.

## Viivästetty tuhoaminen

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Kun aikaikkuna on `D` päivää (0–30, oletuksena 7), tilannevedoksen poisto, säilön tyhjennys (`rdc backup purge`) ja säilytystä vähentävä muutos odottavat kaikki `D` päivää, ja ne voi siihen asti perua komennolla `undelete` tai `purge --cancel`. Poistettu tilannevedos on edelleen palautettavissa odotuksen ajan, ja omistajalle ja ylläpitäjille ilmoitetaan heti. Säilytystä lisäävä muutos tulee voimaan välittömästi. Tyhjennys (purge) poistaa tiedot, kun aikaikkuna päättyy. Tilannevedoksen poiston tai säilytystä vähentävän muutoksen jälkeen tiedot poistetaan `D + 7` päivää pyynnön jälkeen.

Rajoitukset: aikaikkunaa valvoo tilipalvelin, ei objektivarasto, joten tämä ei ole WORM-tallennusta. Se ei suojaa omistajalta tai ylläpitäjältä, joka odottaa ajan umpeen, eikä itse tallennustilan menetykseltä, kun kohteita on vain yksi.

## Käytössä oleva ja odottava tallennustila

`rdc backup usage` ilmoittaa kaksi lukua. Käytössä oleva on se, mitä säilytetyistä tilannevedoksista voidaan palauttaa, ja vain se lasketaan paketin kiintiöön. Odottava on tallennustilaa, johon mikään säilytetty tilannevedos ei enää viittaa. Sitä säilytetään 7 päivän lisäajan verran ennen poistamista, eikä siitä veloiteta.

Odottavan tallennustilan yläraja on kaksinkertainen paketin kiintiöön nähden. Ylärajan ylittyessä virralta, joka on tallentanut alle 60 minuuttia sitten, evätään uusi lähetys, kunnes tilaa vapautuu, ja ajo jää [suojaustavoitteestaan](/fi/docs/backup-restore-critical). Tunnin välein tai harvemmin ajettavaa virtaa ei koskaan estetä. `rdc backup reconcile --check` vertaa tallennettujen tavujen kirjanpitoa varastoon ja päättyy koodiin 1, jos ne eroavat.

## Aiheeseen liittyvää

- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Siivous](/fi/docs/pruning)
- [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations)
