---
title: "Portaalin ajon tiedot"
description: "Yhden ajon sivu: tila, ajaja, kesto, vaiheet ja tuloste sekä painikkeet Aja uudelleen ja Aja nyt."
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: fi
sourceHash: "b631255504a41703"
---

# Portaalin ajon tiedot

Jokaisella tallennetulla ajolla on sivu osoitteessa **/account/console/runs/:runId**. Sinne pääset linkistä **Ajon tiedot** sivun [Ajot](/fi/docs/portal-runs) riviltä. Sivun otsikko on muotoa ”komento koneella kone”, ja ajon tunniste näkyy sen alla pienellä.

## Lukittu konfiguraatio

Ajon tuloste on salattu organisaation konfiguraatioavaimella. Kun konfiguraatio on lukittu, sivu näyttää vain lukon ja tekstin **Avaa lukitus nähdäksesi tämän ajon** sekä lukituksen avauksen kehotteen. Ajosta ei lueta eikä näytetä mitään ennen kuin konfiguraation lukitus on avattu, koska jo komento ja tila paljastaisivat, mitä ajettiin.

## Tiedot ja vaiheet

Kun lukitus on avattu, kortti näyttää:

- **Tila** tekstinä ja merkkinä.
- **Ajaja**: kirjautunut käyttäjä tai tiimikaveri.
- **Alkanut** selaimen paikallisena aikana.
- **Kesto**, tai **Käynnissä**, kun ajo on yhä kesken.
- **Virhekoodi**, jos ajo epäonnistui.

Jos ajo ilmoitti ajastettuja vaiheita, näkyviin tulee lisäksi **Vaiheet**-kortti, jossa on kunkin vaiheen kesto.

## Tuloste

**Tuloste**-kortti näyttää ajon tulosteen viimeiset 8 kt. Jos tuloste oli pidempi, rivillä lukee **Näytetään tulosteen viimeiset 8 kt**. Jos ajo ei tulostanut mitään, lukee **Tulostetta ei tallennettu.**, ja jos tulostetta ei voi avata nykyisellä avaimella, siitä kerrotaan punaisella.

## Käynnissä oleva työ

Irrotettuna ajettava ajo, joka on yhä kesken, saa **Käynnissä oleva työ** -osion, joka seuraa työtä sen koneella vaiheineen ja lokeineen. Päättynyt ajo ei koskaan kysy suorittajalta, joten kone, joka ei enää tunne työtä, ei voi muuttaa tallennettua vastausta virheeksi.

## Aja uudelleen ja Aja nyt

**Aja uudelleen** kirjoittaa tallennetun komentorivin Päätteeseen eikä aja mitään, joten kaikki tavalliset tarkistukset ovat edelleen voimassa, kun painat Enteriä. Salaisuuksien peittämisen poistamat valitsimet jätetään tyhjiksi ja luetellaan kohdassa **Anna uudelleen**, ja valitsimet, joita tässä versiossa ei enää ole, jätetään pois ja nimetään. Painike odottaa, kunnes ajo on vastannut, ja se on poissa käytöstä syineen, jos komentoa ei enää ole.

**Aja nyt** näkyy vain ajon käynnistäjälle ja vain, kun kyseessä on komento, joka ei ole tuhoava eikä sisältänyt peitettyä argumenttia. Yksi napsautus lähettää tallennetut argumentit ja avaa uuden ajon sivun. Avustajan käynnistämässä ajossa on sen sijaan **Avaa keskustelu**.

## Ajot, jotka eivät ole saatavilla

Ajo, joka on siivottu pois 30 päivän jälkeen, jota ei ole koskaan ollut tai joka kuuluu tiimille, jota katsoja ei näe, saa yhden neutraalin sivun: **Tätä ajoa ei ole saatavilla. Ajoja säilytetään 30 päivää.** sekä linkin takaisin Ajot-sivulle. Vastaus on kaikissa tapauksissa sama, joten se ei paljasta mitään toisen tiimin ajoista. Jos luku epäonnistuu muusta syystä, näkyviin tulee lause ja **Lataa uudelleen**, joka vain lukee uudelleen.
