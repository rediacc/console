---
sourceHash: "f82c6ac1acdcbd91"
sourceCommit: "b8e332b73573133a282b5c508bc049af1fbeb581"
title: Panganduse järjepidevus elektrikatkestuse ajal
description: Hoia pangandusoperatsioone käigus elektrikatkestuste ajal mandritevaheline andmete peegeldamisega.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: et
---

> **Kui tuled kustuvad, su äri jätkub.**

**Märkus:** See on **kasutusjuhu näide**, mis demonstreerib, kuidas Rediacc saab seda probleemi lahendada. Idufirmana esindavad need stsenaariumid potentsiaalseid rakendusi, mitte lõpetatud juhtumiuuringuid.

**Kriisiskenaarium:** Massiivne elektrikatkestus mõjutas Hispaaniat ja Portugali 28. aprillil 2025, mille käivitas Prantsusmaal kahjustatud ülekandeliin. Elektrikatkestus lõhkus kriitilise IT-infrastruktuuri, mistõttu suurpangad ja tehnoloogiaettevõtted kaotasid juurdepääsu oma süsteemidele.

## Probleem

Ibeeria elektrivõrk koges katastroofilist tõrkekaskaadi:

* **Tulekahju Edela-Prantsusmaal** kahjustas kriitilist ülekandeliini
* Kahjustus põhjustas piiriüleste ühenduste **äkilise katkemise**
* Hispaania ja Portugal muutusid Euroopa elektrivõrgust **elektriliselt isoleerituks**

**Mõju ettevõtetele:**
* Andmekeskused üle Hispaania kogesid **kohest toitekatkestust**
* Varuagregaadid ei käivitunud mitmes kohas juhtimissüsteemide tõrgete tõttu
* Pangasüsteemid läksid võrguühenduseta, takistades tehinguid üle kogu riigi

**IT-infrastruktuuri väljakutsed:**
* **Kohalikud varusüsteemid** olid ebatõhusad, kuna asusid samas mõjutatud piirkonnas
* **Hädaolukorra taastamisprotseduurid** sõltusid kohalikust juurdepääsust füüsilistele serveritele
* **Ärijätkuvuse plaanid** ei arvestanud üleriigilise elektrikatkestusega, mis kestab üle 4 tunni

## Kriisi mõju

IT-teenuste katkestus viis:
* **Finantstehingud viibisid** kogu riigis
* Kriitilised äriandmed olid tundide kaupa kättesaamatud
* Suuremad e-kaubanduse platvormid kogesid täielikku sulgemist
* Klienditeenindusse süsteemid ebaõnnestusid mitmes tööstusharus

## Rediacc lahendus

Nii võiks pank valmistuda teise asukohaga teisel mandril:

![Panganduse järjepidevus elektrikatkestuse ajal](/img/blackout-continuity.svg)

### 1. **Mandritevaheline andmete peegeldamine**
* Panga põhiandmebaaside koopiad lähevad **ajakava järgi** Ameerika Ühendriikide andmekeskustesse
* Iga koopia on nii vana kui selle viimane käivitus. Hilisemaid muudatusi selles pole

### 2. **Sujuv operatiivne üleminek**
* Kui Hispaania serverid jäävad vooluta, **käivitab meeskond koopiad** USA serverites ja suunab domeeni sinna
* Kliendid näevad katkestust, kuni koopiad töötavad ja domeen on ümber lülitatud

### 3. **Kaugteenuste jätkamine**
* Kõnekeskused mõjutamata riikides pääseksid replitseeritud süsteemidele ja jätkaksid klienditoe pakkumist
* Mobiilipanganduse rakendused püsiksid toimivana, ühendudes alternatiivsete andmekeskustega

## Potentsiaalne tulemus

**Ärijätkuvus:**
* Pank, millel on koopia teises piirkonnas, saab kliente taas teenindada ajal, kui kohalik vool veel puudub

**Teenuse järjepidevus:**
* Pank saaks jätkata tehingute töötlemist ajal, mil teise regioonita asutused seda ei suudaks

**Finantskaitse:**
* Väldiks kahjusid, mis kogunevad iga tunniga, mil maksesüsteem on maas
* Pärast viimast koopiat tehtud muudatused jäävad Hispaania serveritesse, kuni vool taastub
