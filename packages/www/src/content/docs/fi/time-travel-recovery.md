---
title: Aikamatkapalautus
description: "Palauta viikkoja sitten poistetut tiedot säilön tilannevedoksista, vaikka ne ovat jo poistuneet tavallisista varmuuskopioista."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: fi
sourceHash: "e627d20115d988d3"
---

> **Kun muut menettävät tiedot lopullisesti, sinä voit matkustaa ajassa taaksepäin.**

**Huomautus:** Tämä on **käyttötapausesimerkki** siitä, miten Rediacc käsittelee tällaisen ongelman. Rediacc on startup-yritys. Nämä ovat realistisia tilanteita, joita varten tuote on rakennettu, eivät toteutuneita asiakastapauksia.

**Kriisitilanne:** Uusi työntekijä **poisti vahingossa** tärkeitä rivejä tuotantotietokannasta 3 viikkoa sitten. Varmuuskopiojärjestelmäsi säilyttää vain 2 viikon historian. Tavallisessa ympäristössä tiedot ovat menetettyjä.

## Ongelma

Mehmet ylläpitää suuren verkkokauppa-alustan tietokantaa. Eräänä aamuna asiakkaat alkavat valittaa, että vanhat tilaustiedot **eivät enää näy**. Hän selvittää asiaa. Vasta palkattu insinööri oli **poistanut vahingossa** tärkeitä rivejä tuotantotietokannasta 3 viikkoa sitten, koska hän oli **ottanut yhteyden tuotantotietokantaan testiympäristön sijaan**. Klassinen virhe. Jokainen tietokannan ylläpitäjä on joko tehnyt sen itse tai nähnyt uuden työntekijän tekevän sen.

**Nykyinen varmuuskopiojärjestelmä:**
* Täydet varmuuskopiot otetaan kerran viikossa
* **Lisäävät varmuuskopiot** tallennetaan päivittäin

**Pulma:** poisto tapahtui **ennen vanhinta varmuuskopiota, joka on vielä tallessa**, joten kadonneet tiedot eivät ole yhdessäkään varmuuskopiotiedostossa. Päivittäisissä varmuuskopioissa on **vain viimeisten 2 viikon muutokset**, joten **poistettuja rivejä ei voi palauttaa**.

## Kriisin vaikutus

Kadonneiden tietojen takia:
* Yritys **ei pysty käsittelemään** asiakkaidensa **maksunpalautuspyyntöjä**
* Maksujärjestelmässä esiintyy ristiriitoja
* Valitukset leviävät nopeasti sosiaalisessa mediassa

**Seuraukset:**
* Asiakastukitiimi on **kovan paineen** alla
* Organisaation maine **kärsii nopeasti**
* Tietojen palauttaminen käsin tuo takaisin **vain osan tiedoista**

**Lisähaaste:**
* Säästääkseen tallennuskuluissa organisaatio säilyttää **vain viimeisten 2 viikon varmuuskopiot**
* Poistettuja tietoja ei ole **tuoreissa varmuuskopioissa**

## Rediaccin ratkaisu

Tässä on aikakone, jonka Mehmet rakentaa Rediaccilla:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Tilannevedokset**
* Varmuuskopiointistrategia ottaa säilöstä tilannevedoksen joka tunti, ja säilytyskäytäntö pitää tilannevedokset tallessa yli 3 viikkoa
* Nämä tilannevedokset kattavat myös hetket juuri ennen tietojen poistamista

### 2. **Paluu ajassa taaksepäin**
* Mehmet valitsee ajankohdan juuri ennen poistoa komennolla `rdc backup restore --at`
* 3 viikkoa vanha tilannevedos palautetaan uudella nimellä tuotantotietokannan rinnalle. Kesto riippuu sen koosta

### 3. **Täydellinen palautus**
* Palautetussa kopiossa poistetut rivit ovat yhä tallella. Mehmet kopioi ne takaisin tuotantotietokantaan
* Palautus ei tuo takaisin Rediacciin tallennettuja salaisuuksia. Mehmet asettaa kopion tarvitsemat salaisuudet uudelleen komennolla `rdc repo secret set`

## Lopputulos

* Poistetut rivit ovat **takaisin tuotantotietokannassa**
* Tuotantotietokanta **pysyi käynnissä** palautuksen ajan
* Jokainen tunnin välein otettu tilannevedos tallensi **vain muuttuneet tiedot**
