---
title: "Varmuuskopiot, jotka kopioivat vain muutokset"
description: "Varmuuskopioi suuri tietokanta joka päivä ja tallenna vain edellisen ajon jälkeen muuttuneet tiedot."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: fi
sourceHash: "c81d9aebd85c1470"
---

> **Varmuuskopioi joka päivä, kopioi vain muutokset.**

**Huomautus:** Tämä on **käyttötapausesimerkki**, joka näyttää, miten Rediacc varmuuskopioi suuren tietokannan. Olemme startup-yritys, jolla ei vielä ole maksavia asiakkaita, joten pidä tätä tilanteena, jota varten olemme suunnitelleet tuotteen, ei valmiina asiakastapauksena. Tämän kokoinen tietokanta vaatii Enterprise-tilauksen, joka sallii sen: ilman sitä sovellus voi olla enintään 1 TB.

## Ongelma

Mehmet vastaa DevOpsista verkkokauppayrityksessä. Tiimi ottaa 10 Tt:n tietokannastaan **täyden kopion** joka päivä.

**Missä vanha tapa pettää:**
* Jokainen täysi kopio lukee, lähettää ja tallentaa **kaikki 10 Tt uudelleen**
* Tallennustila täyttyy, vaikka päivästä toiseen muuttuu vähän
* Kopio kestää tunteja ja venyy työaikaan

## Kriisin vaikutukset

* Tallennuskulut kävivät IT-budjetille **kestämättömiksi**
* Varmuuskopioikkunat ylittivät käytettävissä olevan huoltoajan
* Järjestelmän suorituskyky heikkeni varmuuskopioinnin aikana
* Tietojen menetyksen riski kasvoi keskeneräisten varmuuskopioiden vuoksi

## Rediaccin ratkaisu

Mehmet löysi Rediaccin. Sen avulla:

![Varmuuskopiointikaavio](/img/backup-optimization.svg)

### Älykäs varmuuskopiointitekniikka
* Jokaisen varmuuskopion voi palauttaa kuin **täyden varmuuskopion**, mutta fyysisesti tallennetaan vain **muuttunut data**
* Jos esimerkiksi 10 Tt:n tietokannassa on **keskimäärin 100 Gt päivittäisiä muutoksia**, järjestelmä **tallentaa vain nuo 100 Gt**
* Jokainen tilannevedos **palautuu suoraan** ilman inkrementtien ketjua. Rediacciin tallennetut salaisuudet eivät palaudu sen mukana, vaan ne asetetaan uudelleen komennolla `rdc repo secret set`

### Keskeiset edut

**1. Kustannussäästöt**
* Kun muutoksia on päivittäin **100 Gt**, kuukauden päivittäiset varmuuskopiot lisäävät ensimmäisen 10 Tt:n päälle **noin 3 Tt** eikä **300 Tt** päivittäisiä täysiä kopioita

**2. Toimii minkä tahansa teknologiapinon kanssa**
* Rediacc varmuuskopioi säilön koko levyn, joten se toimii minkä tahansa siellä ajettavan tietokannan kanssa, esimerkiksi **MySQL:n, PostgreSQL:n, MongoDB:n** tai SQL Serverin
* Eri järjestelmiin ei tarvita **erillistä osaamista**

**3. Nopeammat syklit, vähemmän laitteistoa**
* Myöhemmät varmuuskopiot lähettävät vain muutokset, joten ne kestävät vähemmän aikaa kuin ensimmäinen
* Tässä esimerkissä jokainen myöhempi varmuuskopio kopioi **99 % vähemmän dataa** kuin täysi kopio (100 Gt eikä 10 Tt)

## Tulos

Rediaccin avulla tiimi:
* Tallentaa tässä esimerkissä kuukauden jälkeen **noin 13 Tt** eikä 300 Tt
* Yhdenmukaisti varmuuskopioinnin ja palautuksen prosessit
* Täytti kaikki tarpeensa **yhdellä ratkaisulla** eri tietokantajärjestelmille
