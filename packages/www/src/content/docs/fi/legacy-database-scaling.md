---
title: "Vanhan tietokannan skaalaus"
description: "Skaalaa vanhoja tietokantoja ilman migraatiota kopioimalla data säännöllisesti muille palvelimille ja jakamalla lukukyselyt."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: fi
sourceHash: "2655892f756dd63a"
---

> **Vanha tietokantasi jarruttaa sinua. Vapaudu siitä rikkomatta sitä.**

**Huomautus:** Tämä on **käyttötapausesimerkki**, joka näyttää, miten Rediacc voi ratkaista tämän ongelman. Rediacc on startup-yritys, ja nämä tilanteet ovat mahdollisia käyttökohteita, eivät toteutuneita asiakastapauksia.

**Kriisitilanne:** Vaikka palvelimien määrä kasvatettiin Kubernetesilla 10-kertaiseksi, suorituskyky parani vain 2-kertaiseksi. Asiakkaat valittivat hitaista kyselyistä, kustannukset nousivat ilman tyydyttäviä tuloksia ja maine oli vaarassa.

## Ongelma

Organisaation palveluilla pilviympäristössä oli **vaikeuksia vastata**. Ratkaisuksi ohjelmistotiimi:
* Teki **horisontaalisen skaalauksen Kubernetesilla** ja **kasvatti palvelimien määrän 10-kertaiseksi**
* Suorituskyky parani **vain 2-kertaiseksi**

**Pullonkaulan tunnistaminen:**
* Ymmärrettiin, että ongelman lähde oli **vanha tietokanta, jota ei voi skaalata**
* Tietokanta ei pystynyt toimimaan hajautetusti kuten nykyaikaisissa arkkitehtuureissa

**Pulma:**
* Siirtyminen nykyaikaiseen tietokantaan **voisi kestää vuosia** → se vaati koodin uudelleenkirjoittamista, datan migraatiota ja testausta
* Kustannukset ja ajanhukka eivät olleet hyväksyttäviä

## Kriisin vaikutus

* Asiakkaat valittavat **hitaista kyselyistä**
* Palvelinkustannukset kasvavat, mutta **suorituskyky ei ole tyydyttävä**
* **Maineen menettämisen** riski kasvaa kilpaillulla markkinalla

## Rediaccin ratkaisu

Järjestelmäinsinööri Yüksel käyttää Rediaccin ristiinvarmuuskopiointia:

![Vanhan tietokannan skaalaus](/img/legacy-scaling.svg)

### 1. **Säännölliset datakopiot**
* Vanhan tietokannan muutokset siirrettiin muille palvelimille **10–15 minuutin välein**
* Vain **muuttunut data** siirretään, ei koko tietokantaa

### 2. **Kyselyiden jakaminen**
* Lukukyselyt **jaettiin usealle koneelle**. Klusterissa Rediacc hajauttaa ne. Yksittäisillä palvelimilla sovelluksen on lähetettävä ne sinne
* Kirjoitukset pidettiin **päätietokannassa** eheyden varmistamiseksi

### 3. **Edullinen skaalaus**
* Vanhaa tietokantaa tuettiin lisäpalvelimilla **muuttamatta sitä**
* Uutta laitteistoa ei tarvinnut hankkia → **pilvipalvelimia vuokrattiin tuntiperusteisesti** kustannusten optimoimiseksi

## Tulos

**Suorituskyvyn paraneminen:**
* Lukukyselyt jaetaan usealle palvelimelle, joten päätietokannan vastattavaksi jää vähemmän
* Lukukyselyille voi lisätä palvelimia tarpeen mukaan

**Kustannusten hallinta:**
* Vanhaa järjestelmää ei tarvinnut kirjoittaa uudelleen → **taloudelliset resurssit säilyivät**

**Ajansäästö:**
* Uudelleenkirjoitusta tai siirtoa toiseen tietokantaan ei tarvita
* Kopiot ovat enintään 15 minuuttia vanhoja. Se sopii raportteihin ja hakuihin, ei kyselyihin, jotka tarvitsevat tuoreimman datan
