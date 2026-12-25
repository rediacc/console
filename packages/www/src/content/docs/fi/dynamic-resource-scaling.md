---
title: Dynaaminen resurssien skaalaus
description: Rakenna pilviarkkitehtuuri, joka joustaa rajattomasti tekoälyn koulutukseen ja vaihteleviin työkuormiin.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: fi
sourceHash: "ba3896538af7b133"
---

> **Onko pilviarkkitehtuurisi jäykkä? Rakenna rajattomalla joustavuudella.**

**Huomautus:** Tämä on **käyttötapausesimerkki**, joka näyttää, miten Rediacc voi ratkaista ongelman. Rediacc on startup-yritys, ja nämä tilanteet ovat mahdollisia käyttökohteita, eivät toteutuneita asiakastapauksia.

**Kriisitilanne:** Tekoälyn koulutusajat **pitenivät 2–3-kertaisiksi**, mikä viivästytti projekteja. Insinöörien tuottavuus kärsi selvästi, kun he odottivat resursseja, ja organisaation kilpailuetu oli vaarassa.

## Ongelma

Organisaation ohjelmistoinsinööreillä on suorituskykyongelmia **omissa tiloissa olevilla** palvelimilla, joita käytetään **tekoälymallien koulutukseen**:
* **Toimistoaikana** (08:00–17:00) palvelinpyynnöt nousevat 99 %:iin kapasiteetista
* Koulutus vaatii paljon laskentatehoa, eikä laitteisto **riitä** siihen

**Ratkaisun etsiminen:**
* Palvelinpäivityksen hintaa **ei pidetä järkevänä**, koska päivittäinen käyttö on **6–7 tuntia**
* Pilveen siirtymistä harkitaan, mutta **tiedonsiirron hinta** ja **synkronointiongelmat** ovat esteinä

## Kriisin vaikutukset

* Tekoälyn koulutusajat **pitenevät 2–3-kertaisiksi**, projektit viivästyvät
* Insinöörien **tuottavuus kärsii**, kun he odottavat resursseja
* Organisaatio on vaarassa **menettää vähitellen kilpailuetunsa**

## Rediaccin ratkaisu

Järjestelmäinsinööri Yüksel kehittää Rediaccilla **hybridimallin**:

![Hybridipilven skaalaus](/img/hybrid-cloud-scaling.svg)

### 1. **Välitön siirto pilveen**
* Toimistoaikana omissa tiloissa toimivat palvelut kloonataan pilveen **kaikkine tietoineen ja asetuksineen**

### 2. **Dynaaminen skaalaus**
* Pilviympäristöstä vuokrataan palvelimia **niin paljon kuin tekoälyn koulutus tarvitsee**
* Laskentateho kasvaa vuokrattujen palvelinten määrän mukana

### 3. **Yöllinen synkronointi**
* Työpäivän päätteeksi tiimi **vetää pilvikopion takaisin** omiin tiloihin
* Yöllä työskentelevät insinöörit jatkavat työtään **ajantasaisilla tiedoilla**

## Lopputulos

**Kustannusetu:**
* Pilvipalvelimet vuokrataan **tuntiperusteisesti**, vain silloin kun niitä tarvitaan
* Omien palvelinten päivitystarve **poistui**

**Suorituskyvyn paraneminen:**
* Koulutus ajetaan vuokratuilla palvelimilla eikä enää odota omia palvelimia
* Insinöörit eivät enää odota vapaata palvelinta toimistoaikana

**Joustava työskentely:**
* Takaisin vedetty kopio korvaa omissa tiloissa olevan, joten työtä tehdään **yhdellä puolella kerrallaan**
* Yövuoro työskentelee **viimeisimmän vedon tilalla**
