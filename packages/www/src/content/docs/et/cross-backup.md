---
title: Ristivarunduse strateegia
description: "Teie varukoopia ei toimi hetkel, kui tema masin rikki läheb. Rediacc kopeerib hetktõmmised eraldi masinasse, et ühe ketta rike ei võtaks kaasa kõike."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: et
sourceHash: "f117f85c835ef55c"
sourceCommit: "080291626bc44ee7bc452f029b614dfd5c6ca319"
---

> **Kas sinu andmed jäävad katastroofis alles? Hoia koopiat teises masinas.**

**Märkus:** See on **kasutusjuhtumi näide**, mis näitab, kuidas Rediacc suudab seda probleemi lahendada. Need stsenaariumid esindavad potentsiaalseid rakendusi, mitte lõpetatud juhtumiuuringuid.

**Kriisiolukord:** Kliendikõne paljastab katkestuse: **ketta rike**. Kaugvarundusserveri viimane varukoopia oli **3 nädalat vana**. Kolm nädalat andmeid on kadunud.

## Probleem

Ainsa varukoopia hoidmine samas masinas kui kaitstavad andmed ei ole strateegia. Üks sündmus võib hävitada mõlemad:
* Riistvara rikked
* Küberrünnakud
* Füüsilised katastroofid nagu sõda, maavärin, tulekahju, üleujutus
* Eksimus, mis kustutab kogu masina

**Lahenduse otsimine:**
* Otsustatakse varundada 20 TB andmeid **kaugserverisse**
* Täiskoopia võtab tavapäraste meetoditega aga **2 nädalat** ja koormab ühenduse täis

## Kriisi mõju

Pärast kliendikõnet:
* Märgatakse, et **teenused ei tööta**
* Tuvastatakse **ketta rike**
* Kaugvarundusserverit kontrollides selgub, et **viimane varukoopia tehti 3 nädalat tagasi**

**Tagajärjed:**
* Ketta käsitsi taastamise katsed **ebaõnnestuvad**
* 3-nädalase andmekao tõttu **tühistatakse kliendilepingud**
* Organisatsiooni **maine saab tõsiselt kahjustada**

## Rediacci lahendus

![Ristivarunduse strateegia](/img/cross-backup.svg)

### 1. **Esmane varukoopia**
* Esimesel korral võtab 20 TB andmete ülekanne kaugserverisse 2 nädalat

### 2. **Tunniajased ristivarukoopiad**
* Iga tund viiakse teises masinas olev koopia **ajakohaseks**, kuid edastatakse **ainult muutunud andmed**

### 3. **Ettevalmistus katastroofistsenaariumiteks**
* Andmeid saab varundada isegi **mandritevahelist** serveritesse
* Kui põhimasin rikki läheb, saab viimase tunnise käivituse koopia käivitada teises masinas

## Tulemus

**Aja kokkuhoid:**
* Pärast esimest ülekannet saadab iga käivitus **ainult muutunud andmed**, mitte uuesti 20 TB
* Rikke korral võivad kaduda muudatused pärast viimast käivitust, **kuni 1 tund**, kui käivitused lõpevad õigel ajal

**Kulude optimeerimine:**
* Iga tunnine käivitus kasutab ainult oma muudatuste jaoks vajalikku ribalaiust

**Katkematu ärijätkuvus:**
* Kui põhiserver rikki läheb, käivitub koopia teises serveris. Kestus sõltub rakendusest
