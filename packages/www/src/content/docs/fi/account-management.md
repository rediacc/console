---
title: Tilin hallinta
description: Organisaatiot, jäsenet, roolit ja tiimit Rediaccissa.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: fi
sourceHash: "150de50f3b9d6cab"
---

# Tilin hallinta

Kun rekisteröit tilin, sille luodaan automaattisesti organisaatio. Organisaatio on ylin taso, johon kuuluvat koneet, säilöt, tilaukset ja niiden parissa työskentelemään kutsutut ihmiset. Jokaisella tilillä on tasan yksi organisaatio, ja jokainen tiimi ja resurssi kuuluu siihen. Paketit, laskutus ja lisensointi käsitellään sivulla [Tilaus ja lisensointi](/fi/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organisaatiot

Jokaisella organisaatiolla on yksilöllinen nimi, joka on oletuksena omistajan sähköpostiosoite, tilaus sekä oletustiimi, johon jokainen jäsen liittyy automaattisesti. Uudet tilit aloittavat Free-paketilla. Rekisteröitymisen yhteydessä valittu data-alue on pysyvä, ja portaalin aluemerkki näyttää sen. Katso [Data-alueet](/fi/docs/data-regions).

## Pakettien rajat

Jokainen paketti määrää, montako lisenssiä tilaukseen kuuluu ja mitkä rajat niistä seuraavat. Yksi lisenssi kattaa enintään 5 konetta. Se, miten kone lasketaan, kerrotaan sivulla [Koneet ja klusterit](/fi/docs/subscription-licensing-slots).

| Paketti | Lisenssit | Koneet | Säilön koko (Gt) | Pystytykset kuukaudessa | Käyttäjät | Säilöt | Suorittimet konetta kohden |
|---|---|---|---|---|---|---|---|
| Maksuton lisenssi | 1 | Rajaton määrä | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1–{{limit:PROFESSIONAL.floatingMax}} | 5 lisenssiä kohden | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} lisenssiä kohti | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1–{{limit:BUSINESS.floatingMax}} | 5 lisenssiä kohden | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} lisenssiä kohti | Ei rajaa | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | vähintään {{limit:ENTERPRISE.floatingMin}} | 5 lisenssiä kohden | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} lisenssiä kohti | Ei rajaa | Ei rajaa | Ei rajaa |

Enterprise-paketin säilön koko ja kuukausittaiset pystytykset ovat oletusarvoja, joita Enterprise-tarjouksessa voidaan nostaa. Hinnat ovat [hinnastosivulla](/fi/pricing).

## Jäsenet ja roolit

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rooli | Oikeudet |
|---|---|
| Omistaja | Täysi hallinta: laskutus, omistajuuden siirto, kaikki jäsenet ja tiimit |
| Ylläpitäjä | Kutsua ja poistaa jäseniä, hallita tiimejä, mitätöidä API-tunnuksia |
| Jäsen | Nähdä organisaation tiedot, luoda API-tunnuksia, käyttää omia tiimejään |

Vain omistaja hallinnoi laskutusta: paketin aloittamista, laskutusprofiilin muuttamista, paketin päivittämistä tai irtisanomista. Irtisanottu paketti on voimassa jo maksetun jakson loppuun, minkä jälkeen tili siirtyy Free-pakettiin. Katso [Irtisanominen ja peruuttaminen](/fi/docs/subscription-licensing#cancelling-and-withdrawing).

### Jäsenen kutsuminen

1. Avaa portaalissa **Organisaatio > Jäsenet**.
2. Kirjoita työsähköpostiosoite kohtaan **Kutsu jäsen**.
3. Valitse **Lähetä kutsu**. Kutsu odottaa, kunnes se hyväksytään.

Odottavat kutsut lasketaan paketin käyttäjärajaan. Kun jäsen poistetaan, hänen API-tunnuksensa ja konfiguraatiovaraston tunnuksensa mitätöidään heti.

## Tiimit

Tiimit rajaavat resursseja organisaation sisällä. Jokaisella organisaatiolla on alussa oletustiimi.

![Team Structure](/img/account-team-structure.svg)

| Tiimirooli | Oikeudet |
|---|---|
| Tiimin ylläpitäjä | Lisätä ja poistaa tiimin jäseniä |
| Jäsen | Käyttää tiimin resursseja |

Organisaation omistajat ja ylläpitäjät pääsevät jokaiseen tiimiin, vaikka eivät ole sen jäseniä.

## Aiheeseen liittyvää

- [Tilin turvallisuus ja API](/fi/docs/account-security)
- [Tilaus ja lisensointi](/fi/docs/subscription-licensing)
- [Delegointivarmenteet](/fi/docs/license-chain-delegation)
- [Portaalin ilmoitukset ja sähköposti-ilmoitukset](/fi/docs/portal-notifications)
