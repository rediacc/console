---
title: Tapahtumat, istunnot ja asetukset
description: Tarkastele kirjautumisistuntoja ja tilin tapahtumia sekä hallitse profiilia, salasanaa ja kaksivaiheisen todennuksen asetuksia.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: fi
sourceHash: "26539a11dfb215b1"
---

# Tapahtumat, istunnot ja asetukset

Kaksi portaalin sivua koskee henkilökohtaista turvallisuutta: Tapahtumat näyttää, kuka teki mitäkin ja mistä, ja Tilin asetuksissa ovat kirjautumistiedot.

## Tapahtumat ja istunnot

Tapahtumat-sivu osoitteessa **/account/activity** luettelee kaikki sisäänkirjautuneet istunnot IP-osoitteineen ja laitteineen.

- **Mitätöi** päättää yhden istunnon.
- **Mitätöi muut istunnot** päättää kaikki paitsi nykyisen.

Istuntojen alla on tapahtumahistoria, jossa on tyyppisuodatin, kunkin tapahtuman lähde ja tekijä sekä **Näytä tiedot** koko tietuetta varten.

Historialla on kaksi näkyvyysaluetta. Henkilökohtainen näyttää vain jäsenen omat tapahtumat. Organisaatio näyttää omistajille ja ylläpitäjille kaikkien jäsenten tapahtumat, ja aluevalitsimella sen voi rajata nykyiseen tiimiin tai kaikkiin tiimeihin.

`rdc` lisää tähän historiaan koneilla suorittamansa komennot. Tällaisessa tapahtumassa on koneen ja sovelluksen nimet, komento, sen tulos ja epäonnistumisen jälkeen virheteksti. Sitä säilytetään kolme kuukautta. [Itse ylläpidetyllä tilipalvelimella](/fi/docs/on-premise) sitä säilytetään yhtä kauan kuin palvelimen muita tapahtumia.

## Tilin asetukset

Asetusikkunan Tili-välilehdellä osoitteessa **/account/settings** ovat kirjautumistiedot. Turvallisuuden yhteenveto näyttää aktiivisten istuntojen määrän ja viimeisimmän turvallisuustapahtuman sekä linkin Tapahtumat-sivulle.

- **Profiili.** Yrityksen nimi ja tilin sähköpostiosoite. Sähköpostiosoitteen muutos vahvistetaan sähköpostitse.
- **Näyttönimi.** Muutos lähetetään perustelun kanssa, ja se tulee voimaan, kun ylläpitäjä hyväksyy sen. Odottavassa tai hylätyssä pyynnössä näkyy sen huomautus.
- **Salasana.** Vaihda nykyinen salasana tai aseta salasana tilille, jolle kirjaudutaan vain kirjautumislinkeillä.
- **Kaksivaiheinen todennus.** Ota todennussovellus käyttöön tai poista se käytöstä antamalla vahvistuskoodi.
- **Palauteraportit.** Valitse, jaetaanko CLI:n virheraportit organisaation ylläpitäjille ja tarjoaako konsoli vikailmoituksen lähettämistä, kun Rediaccin ongelma aiheuttaa virheen.

## Aiheeseen liittyvää

- [Tilin turvallisuus ja API](/fi/docs/account-security)
- [Tilin hallinta](/fi/docs/account-management)
