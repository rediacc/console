---
sourceHash: "2655892f756dd63a"
title: Päranddandmebaasi skaleerimine
description: "Skaleeri pärandandmebaase ilma migratsioonita: kopeeri andmed regulaarselt teistesse serveritesse ja jaota lugemispäringud."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: et
---

> **Teie päranddandmebaas pidurdab teid. Vabanege sellest, ilma seda lõhkumata.**

**Märkus:** See on **kasutusnäide**, mis demonstreerib, kuidas Rediacc seda probleemi lahendada saab. Rediacc on idufirma ning need stsenaariumid on võimalikud rakendused, mitte lõpetatud juhtumiuuringud.

**Kriisistsenaarium:** Vaatamata serverite kümnekordisele skaleerimisele Kubernetesiga paranes jõudlus vaid kaks korda. Kliendid kaeblesid aeglaste päringute üle, kulud kasvasid rahuldamatute tulemustega ning maine oli ohus.

## Probleem

Organisatsiooni teenused pilvekeskkonnas **ei suutnud päringutele vastata**. Lahendusena tegi tarkvarameeskond järgmist:
* Viis läbi **horisontaalse skaleerimise Kubernetesiga** ja **suurendas serverite arvu kümme korda**
* Nägi, et jõudlus paranes **vaid kaks korda**

**Kitsaskoha tuvastamine:**
* Selgus, et probleemi allikas on **päranddandmebaas, mida ei saa skaleerida**
* Andmebaas ei suutnud töötada hajusalt nagu kaasaegsed arhitektuurid

**Dilemma:**
* Kaasaegsele andmebaasile migreerimine **võis võtta aastaid** -- see nõudis koodi ümberkirjutamist, andmete migreerimist ja testimisprotsesse
* Kulu ja ajakadu olid vastuvõetamatud

## Kriisi mõju

* Kliendid kaeblevad **aeglaste päringute** tõttu
* Serverikulud kasvavad, kuid **jõudlus ei ole rahuldav**
* **Maine kaotuse** oht kasvab konkurentsitihedas turul

## Rediacc'i lahendus

Süsteemiinsener Yüksel kasutab Rediacci ristvarukoopia funktsiooni:

![Legacy DB Scaling](/img/legacy-scaling.svg)

### 1. **Regulaarsed andmekoopiad**
* Muudatused päranddandmebaasis edastati teistele serveritele **10--15-minutiliste intervallidega**
* **Edastatakse ainult muutunud andmed**, mitte kogu andmebaas

### 2. **Päringujaotus**
* Lugemispäringud **jagati mitme masina vahel**. Klastris jagab Rediacc need ise. Üksikute serverite puhul peab rakendus need sinna ise saatma
* Kirjutamisoperatsioonid jäid **põhiandmebaasi**, et tagada järjepidevus

### 3. **Odav skaleerimine**
* Pärandandmebaasi toetati lisaserveritega **ilma seda muutmata**
* Uut riistvara pole vaja osta -- **pilvservereid renditi tunni kaupa** kulude optimeerimiseks

## Tulemus

**Jõudluse kasv:**
* Lugemispäringud jaotuvad mitme serveri vahel, nii et põhiandmebaas vastab vähematele
* Lugemispäringute jaoks saab vajadusel servereid lisada

**Kulude kontroll:**
* Pärandsüsteemi ei tulnud ümber kirjutada -- **rahalised vahendid säilisid**

**Ajasääst:**
* Vaja pole ei ümberkirjutamist ega üleminekut teisele andmebaasile
* Koopiad on kuni 15 minutit vanad. See sobib aruannete ja otsingute jaoks, mitte päringuteks, mis vajavad kõige uuemaid andmeid
