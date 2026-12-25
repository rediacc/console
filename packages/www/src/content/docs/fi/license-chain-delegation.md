---
title: "Delegointivarmenteet"
description: "Voimassaolosäännöt, yhden aktiivisen varmenteen raja ja delegointivarmenteiden työnkulku portaalissa on-premise-asennuksissa."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: fi
sourceHash: "a3d1a527c6db0f6e"
---

# Delegointivarmenteet

Delegointivarmenne valtuuttaa on-premise-asennuksen allekirjoittamaan lisenssejä omalla avaimellaan tilauksen rajoissa. Organisaatiot, joiden koneet tavoittavat Rediaccin tilipalvelimen, eivät tarvitse sitä. Portaalin sivu **/account/delegation-certs** näkyy kaikille asiakkaille, ja vain voimassaolorajat vaihtelevat paketeittain.

## Mitä varmenne sisältää

Varmenne nimeää tilauksen ja sisältää sen pakettirajat: koneet, säilön koon ja kuukausittaiset myönnöt. Se asettaa myös myöntöjen kokonaisrajan, on-premise-palvelimen julkisen avaimen, ketjun aloituskohdan ja voimassaoloajan. Rediacc allekirjoittaa sen, joten sitä ei voi muokata.

## Voimassaolo

| Paketti | Oletusvoimassaolo | Yläraja |
|---|---|---|
| Free | 15 päivää | 30 päivää |
| Professional | 60 päivää | 120 päivää |
| Business | 90 päivää | 180 päivää |
| Enterprise | 120 päivää | 365 päivää |

Oletusta käytetään, kun pituutta ei pyydetä, ja yläraja on pisin, mitä voi pyytää. Tuki voi asettaa tilaukselle oman arvon, joka korvaa sekä oletuksen että ylärajan, väliltä 1–365 päivää. Jokainen varmenne on lisäksi voimassa enintään tilauksen päättymispäivään asti 3 päivän lisäajalla, joten kuukausitilauksissa varmenteet kohdistuvat laskutusjaksoon.

Luontiikkuna näyttää etukäteen todellisen pituuden ja kertoo, miksi sitä lyhennettiin: paketin yläraja, tilauskohtainen arvo tai tilauksen päättyminen.

Automaattista uusimista käyttävät asennukset uusivat varmenteen, kun voimassaolosta on jäljellä noin kolmannes, mutta ei koskaan aikaisemmin kuin määritetty määrä päiviä ennen vanhenemista (oletuksena 14).

## Yksi aktiivinen varmenne

Tilauksella on enintään yksi aktiivinen varmenne. Jokainen asennus valvoo kiintiöitään omaa paikallista kirjanpitoaan vasten, joten useat varmenteet moninkertaistaisivat kiintiön eikä niitä voisi sovittaa yhteen. Ympäristöt, kuten tuotanto, testiympäristö ja katastrofipalautus, tarvitsevat kukin oman tilauksen.

Toisen varmenteen luominen näyttää ikkunan, jossa on kaksi vaihtoehtoa:

- **Renew (recommended).** Jatkaa nykyistä ketjua. Jo myönnetyt lisenssit toimivat edelleen.
- **Revoke and Create New.** Aloittaa uuden ketjun. Vanhalla varmenteella myönnettyjen lisenssien todentaminen lakkaa, kun sen voimassaolo päättyy. Käytä tätä vain, kun olet siirtynyt uuteen asennukseen, jolla on eri avain, tai kun avain on vaarantunut.

Luonti on rajattu 10 yritykseen tilausta kohti liukuvan 24 tunnin aikana, epäonnistuneet yritykset mukaan lukien. Portaali näyttää, milloin voi yrittää uudelleen.

## Kuka voi tehdä mitä

| Toiminto | Omistaja | Ylläpitäjä | Jäsen |
|---|---|---|---|
| Luettele, katso, lataa | Kyllä | Kyllä | Kyllä |
| Luo, mitätöi, luo automaattisen uusimisen tunnus, käsittele verkosta eristetty uusiminen | Kyllä | Kyllä | Ei |

## Ota automaattinen uusiminen käyttöön

`rdc server install` ottaa sen käyttöön, kun varmenteen myöntää sisään kirjautunut tili. Komento luo tunnuksen ja kirjoittaa arvot `UPSTREAM_URL` ja `UPSTREAM_API_KEY` palvelimen asetuksiin. Portaalissa ei ole painiketta tätä tunnusta varten.

Tunnus ei vanhene eikä anna pääsyä tilille: sillä voi uusia varmenteen ja, jos push-viestien välitys on käytössä, lähettää niitä. Ympäristöasetukset kuvataan sivulla [On-premise-asennus](/fi/docs/on-premise).

## Aiheeseen liittyvää

- [Lisenssiketju ja delegointi](/fi/docs/license-chain)
- [Verkosta eristetty uusiminen ja auditointi](/fi/docs/license-chain-air-gapped)
- [On-premise-asennus](/fi/docs/on-premise)
