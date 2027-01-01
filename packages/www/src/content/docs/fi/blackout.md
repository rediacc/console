---
title: "Pankkitoiminnan jatkuvuus sähkökatkon aikana"
description: "Pidä pankkitoiminta käynnissä sähkökatkojen aikana mantereiden välisellä datan peilauksella."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: fi
sourceHash: "deb68d9e91d5ad5a"
---

> **Kun valot sammuvat, liiketoimintasi jatkuu.**

**Huomautus:** Tämä on **käyttötapausesimerkki**, joka näyttää, miten Rediacc voi ratkaista tämän ongelman. Rediacc on startup-yritys, ja nämä tilanteet ovat mahdollisia käyttökohteita, eivät toteutuneita asiakastapauksia.

**Kriisitilanne:** Laaja sähkökatko vaikutti Espanjaan ja Portugaliin 28. huhtikuuta 2025 sen jälkeen, kun jännite oli noussut nopeasti Espanjan sähköverkossa. Sähkökatko kaatoi kriittisen IT-infrastruktuurin, ja suuret pankit ja teknologiayritykset menettivät pääsyn järjestelmiinsä.

## Ongelma

Iberian sähköverkossa syntyi vakava ketjureaktio:

* **Verkon jännite nousi** nopeasti ja hallitsemattomasti
* Voimalaitokset, joista useimmat olivat Espanjassa, **irtosivat verkosta yksi toisensa jälkeen**
* Espanja ja Portugali jäivät **sähköisesti eristyksiin** Euroopan verkosta

**Vaikutus yrityksiin:**
* Datakeskukset eri puolilla Espanjaa menettivät **sähkönsyötön välittömästi**
* Varavoimageneraattorit eivät käynnistyneet useissa paikoissa ohjausjärjestelmien vikojen vuoksi
* Pankkijärjestelmät putosivat verkosta, mikä esti maksutapahtumat koko maassa

**IT-infrastruktuurin haasteet:**
* **Paikalliset varajärjestelmät** olivat hyödyttömiä, koska ne sijaitsivat samalla katkosta kärsivällä alueella
* **Hätätilanteen toipumismenettelyt** edellyttivät paikallista pääsyä fyysisiin palvelimiin
* **Jatkuvuussuunnitelmissa** ei ollut varauduttu yli 4 tuntia kestävään valtakunnalliseen sähkökatkoon

## Kriisin vaikutus

IT-palveluiden katkos johti seuraavaan:
* **Maksutapahtumat viivästyivät** koko maassa
* Liiketoiminnan kannalta kriittinen data oli saavuttamattomissa tuntikausia
* Suuret verkkokauppa-alustat olivat kokonaan poissa toiminnasta
* Asiakaspalvelujärjestelmät pettivät useilla toimialoilla

## Rediaccin ratkaisu

Näin pankki voisi varautua toisella toimipaikalla toisella mantereella:

![Pankkitoiminnan jatkuvuus sähkökatkon aikana](/img/blackout-continuity.svg)

### 1. **Mantereiden välinen datan peilaus**
* Peruspankkitietokantojen kopiot siirretään **ajastetusti** datakeskuksiin Yhdysvaltoihin
* Jokainen kopio on yhtä vanha kuin sen viimeisin ajo. Myöhemmät muutokset eivät ole mukana

### 2. **Sujuva siirtyminen toiminnassa**
* Kun Espanjan palvelimet menettävät sähköt, tiimi **käynnistää kopiot** Yhdysvaltain palvelimilla ja ohjaa verkkotunnuksen niihin
* Asiakkaat kokevat katkon, kunnes kopiot ovat käynnissä ja verkkotunnus on vaihdettu

### 3. **Palvelu jatkuu etänä**
* Puhelinpalvelukeskukset maissa, joihin katko ei vaikuta, voisivat käyttää monistettuja järjestelmiä ja palvella asiakkaita edelleen
* Mobiilipankkisovellukset pysyisivät toiminnassa yhdistämällä vaihtoehtoisiin datakeskuksiin

## Mahdollinen lopputulos

**Liiketoiminnan jatkuvuus:**
* Pankki, jolla on kopio toisella alueella, voi palvella asiakkaita jälleen, vaikka paikallisesti sähköt ovat yhä poikki

**Palvelun jatkuvuus:**
* Se voisi jatkaa maksutapahtumien käsittelyä, kun taas laitokset, joilla ei ole toista aluetta, eivät voisi

**Taloudellinen suoja:**
* Se välttyisi epäonnistuneiden tapahtumien tappioilta, joita kertyy jokaiselta tunnilta, jonka maksujärjestelmä on alhaalla
* Viimeisen kopion jälkeen tehdyt muutokset pysyvät Espanjan palvelimilla, kunnes sähköt palaavat
