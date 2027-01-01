---
title: "Varmuuskopioiden rajat ja kiintiö"
description: "Rediaccin varmuuskopioiden samanaikaisuuden, säilytyksen ja tallennuskiintiön rajat."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: fi
sourceHash: "d244d01bbed443e3"
---

# Varmuuskopioiden rajat ja kiintiö

Varmuuskopioita rajoittavat samanaikaisuussäännöt, säilytyskäytäntö ja tilauskohtainen tallennuskiintiö.

## Rajat

| Raja | Arvo |
|---|---|
| Tilannevedoksia säilöä kohti | Ei muuta rajaa kuin tallennuskiintiö. Jokaisen tilannevedoksen voi palauttaa itsenäisesti |
| Saman säilön samanaikaiset tilannevedokset | 1. Toinen ajo ohitetaan, sitä ei aseteta jonoon. Aja se uudelleen jälkeenpäin |
| Samanaikaiset kylmät tilannevedokset | 1 tietovarastoa kohti. Toinen `rdc backup snapshot --cold` hylätään heti, eikä se pysäytä mitään |
| Varmuuskopiointiväli | Ei vähimmäisväliä. Lähetysnopeutta voi rajoittaa komennolla `rdc backup strategy set <name> --bwlimit "6M"` |
| Varmuuskopiointi koneelta toiselle | Tuettu. Kohteen tietovarastossa on oltava riittävästi tilaa |

## Säilytys

Säilytys määritellään komennolla `rdc backup retention set` ja valitsimilla `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` tai `--keep-within`. Säilytys pannaan toimeen palvelimella. Käytäntöä voi esikatsella komennolla `rdc backup retention preview`. `rdc backup retention clear` poistaa käytännön, ja silloin paketin tai palvelimen oletus on jälleen voimassa. Jokaisella paketilla on näille arvoille oma ylärajansa.

## Tallennuskiintiö

Tilannevedokset tallennetaan Rediaccin ylläpitämään lohkotallennukseen, jonka käyttö mitataan tilauskohtaisesti **fyysisesti tallennettuina yksilöllisinä tavuina**: se, mikä jää jäljelle kaksoiskappaleiden poiston jälkeen. Tilannevedosten yhteiset tiedot ja samaan haaraumaperheeseen kuuluvien säilöjen yhteiset tiedot lasketaan vain kerran. Pakettikohtainen kiintiö näkyy [hinnastosivulla](/fi/pricing). Tilauksella voi olla oma poikkeava arvonsa, joten tarkista todellinen luku:

```bash
rdc backup usage
```

Rekisteröityneillä (maksuttomilla) tileillä ei ole Rediaccin varmuuskopiotilaa, vaan ne varmuuskopioivat omaan S3-varastoonsa.

Kiintiö tarkistetaan ennen kuin tietoja siirretään. Tilannevedos, joka ylittäisi kiintiön, hylätään, kun kone pyytää lupaa lähettää. Täsmälleen kiintiön täyttäminen on sallittua, ja yhdenkin tavun ylitys hylätään. Vielä kesken olevat lähetykset lasketaan käytetyiksi. Kiintiön ylittäminen ei koskaan poista mitään: uudet lähetykset pysähtyvät ja nykyiset tilannevedokset säilyvät.

## Kun tilaus raukeaa

Varmuuskopiotila muuttuu vain luettavaksi. Nykyiset tilannevedokset pysyvät luettavina, eikä uusia lähetetä. Kun maksullinen paketti päättyy ja tili siirtyy Free-pakettiin, tiedot säilytetään vähintään **30 päivää** ja sitten poistetaan. Kun tilaus vanhenee ilman tätä siirtymistä, tiedot säilytetään **60 päivää**. Pelkkä jäädytys ei poista mitään. Tilaukseen liittyvä maksun palautus keskeyttää poiston.

Komennolla `rdc repo push` koneelta toiselle tehdyt kopiot eivät käytä tätä kiintiötä. Ne päätyvät kohteen tietovarastoon, ja niitä rajoittaa sen vapaa tila.

## Aiheeseen liittyvää

- [Varmuuskopioinnin kohteet](/fi/docs/backup-destinations)
- [Varmuuskopiointi ja palautus](/fi/docs/backup-restore)
- [Rajat ja kiintiöt](/fi/docs/limits)
