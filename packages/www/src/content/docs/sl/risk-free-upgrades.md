---
title: Nadgradnje brez tveganja
description: Preizkusite nadgradnje podatkovnih zbirk brez tveganja s takojšnjimi forki, načrtovanimi varnostnimi kopijami in povišanjem forka.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: sl
sourceHash: "723b6fe2c2aba9e6"
---

> **Preizkusite vse. Ne tvegajte ničesar. Nadgrajujte z zaupanjem.**

Na kratko: Rediacc še nima produkcijskih strank. To je primer uporabe, ki prikazuje, kako arhitektura v praksi obravnava ta scenarij, in ne študija primera iz resnične uvedbe. Takšna velikost zahteva naročilo Enterprise, ki jo dovoljuje: brez njega lahko aplikacija obsega največ 1 TB.

**Krizni scenarij:** Med nadgradnjo podatkovne zbirke je prišlo do **nepričakovane napake**, ki je preprečila tako vrnitev na staro različico kot nadaljevanje na novo. Stranke niso mogle do sistemov, več kot 5000 zaposlenih pa ni moglo delati. Edini izhod je bila popolna obnovitev sistema, ki je inženirjem vzela ure časa, medtem ko je bilo poslovanje ustavljeno.

## Težava

Mehmet upravlja produkcijske podatkovne zbirke, ki si jih njegova ekipa ne more privoščiti ustaviti. Danes nadgrajuje **100 TB veliko podatkovno zbirko PostgreSQL z različice 13 na 14**. Njegov načrt:

1. **Narediti varnostno kopijo** → vendar varnostno kopiranje zaradi količine podatkov traja **več dni**
2. **Nadgradnjo izvesti med vikendom** → oddelki so obveščeni o izpadu v **soboto, 01:00-05:00**

## Vpliv krize

* Med nadgradnjo se pojavi **nepričakovana napaka**
* Podatkovna zbirka **se ne more vrniti na staro različico niti nadaljevati na novo**
* Težave ne morejo rešiti niti zunanje ekipe za podporo

**Posledice:**
* Stranke **ne morejo do sistemov za plačila in naročila**
* Zaposleni v organizaciji (**več kot 5000 ljudi**) ne morejo delati
* Začne se **izguba ugleda** in vse več je pritožb

**Začasna rešitev:**
* Zadnja varnostna kopija se naloži na **nov strežnik** → **strošek strojne opreme se podvoji**
* Podatki od četrtka in petka so **samo v delujočem okolju**, zato pride do izgube podatkov
* Nastaneta **dve podatkovni zbirki različnih različic** → neskladij je vse več

## Rešitev z Rediacc

To se spremeni z Rediacc:

![Nadgradnje brez tveganja](/img/risk-free-upgrades.svg)

### 1. **Takojšnje kloniranje**
* **Klon 100 TB velike podatkovne zbirke nastane v nekaj sekundah**
* Preizkusi nadgradnje se izvajajo **brez vpliva na delujoči sistem**

### 2. **Načrtovane varnostne kopije**
* Urna [strategija varnostnega kopiranja](/sl/docs/backup-restore-schedules) hrani točko obnovitve za vsako uro, vsak zagon pa naloži samo spremenjene celice
* Neuspel korak na vaji se ponovi na svežem forku; varnostne kopije so točke obnovitve za delujoči sistem in ne zapis o tem, kateri korak ni uspel

### 3. **Povišanje**
* Če nadgradnja na forku ne uspe, **delujoče okolje ni prizadeto**
* Če uspe, `rdc repo promote` podatke forka vstavi pod identiteto delujočega repozitorija in stare podatke ohrani kot fork za varnostno kopijo, zato povišanje tega forka spremembo razveljavi
* Povišanje za zamenjavo ustavi oba repozitorija, zapisov, ki jih je delujoči sistem sprejel po forku, pa v povišanih podatkih ni, razen če nadgradnjo ponovite na delujočem repozitoriju ali pisanje najprej zamrznete (`rdc repo freeze`)

## Rezultat

**Prihranek časa in stroškov:**
* Popolna kopija za vajo je nastala v **nekaj sekundah namesto z večdnevno varnostno kopijo**; prva varnostna kopija 100 TB še vedno traja toliko kot nalaganje

**Nadgradnja brez tveganja:**
* Napake so bile najprej odkrite na forku, **preden se je kdo dotaknil delujočega sistema**

**Kratko, načrtovano nedelovanje:**
* Edini izpad je ustavitev in zamenjava pri povišanju, namesto okna čez vikend
