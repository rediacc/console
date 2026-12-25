---
title: "Oporavak putovanjem kroz vrijeme"
description: "Oporavite podatke izbrisane prije nekoliko tjedana iz snimki stanja repozitorija, čak i kad su ih redovite sigurnosne kopije već prestale čuvati."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: hr
sourceHash: "e627d20115d988d3"
---

> **Kad drugi zauvijek gube podatke, vi se možete vratiti u prošlost.**

**Napomena:** Ovo je **primjer upotrebe** koji pokazuje kako Rediacc rješava takav problem. Rediacc je startup. Ovo su realni scenariji za koje je proizvod izrađen, a ne dovršene studije slučaja.

**Krizni scenarij:** novi je zaposlenik prije 3 tjedna **slučajno izbrisao** važne retke iz vaše produkcijske baze podataka. Vaš sustav sigurnosnih kopija čuva samo 2 tjedna povijesti. Uz uobičajeno postavljen sustav ti su podaci izgubljeni.

## Problem

Mehmet vodi bazu podataka velike platforme za e-trgovinu. Jednog se jutra kupci počnu žaliti da stari zapisi o narudžbama **više nisu vidljivi**. Istražuje. Novozaposleni je inženjer prije 3 tjedna **slučajno izbrisao** važne retke iz produkcijske baze jer se **povezao na produkcijsku bazu umjesto na testno okruženje**. Klasična pogreška. Svaki ju je DBA ili sam napravio ili je gledao kako je čini novi kolega.

**Postojeći sustav sigurnosnih kopija:**
* Potpune kopije rade se jednom tjedno
* **Inkrementalne kopije** bilježe se svaki dan

**Dilema:** brisanje se dogodilo **prije najstarije kopije koja se još čuva**, pa izgubljenih podataka nema ni u jednoj datoteci kopije. Dnevne kopije sadrže **samo promjene iz posljednja 2 tjedna**, pa se **izbrisani redci ne mogu oporaviti**.

## Utjecaj krize

Zbog izgubljenih podataka:
* Tvrtka **ne može obraditi zahtjeve za povrat novca** svojih kupaca
* U sustavu plaćanja nastaju nedosljednosti
* Pritužbe se brzo šire društvenim mrežama

**Posljedice:**
* Tim korisničke podrške pod **velikim je pritiskom**
* Ugled organizacije **brzo je narušen**
* Ručni oporavak podataka vraća **samo dio podataka**

**Dodatni izazov:**
* Radi smanjenja troškova pohrane organizacija čuva **samo posljednja 2 tjedna sigurnosnih kopija**
* Izbrisanih podataka nema u **novijim sigurnosnim kopijama**

## Rješenje sa sustavom Rediacc

Evo kako Mehmet sa sustavom Rediacc slaže svoj „vremenski stroj”:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Snimke stanja**
* Strategija sigurnosnog kopiranja svakog sata radi snimku stanja repozitorija, a pravila čuvanja čuvaju snimke dulje od 3 tjedna
* Te snimke obuhvaćaju i trenutke neposredno prije brisanja podataka

### 2. **Povratak u prošlost**
* Mehmet naredbom `rdc backup restore --at` bira vrijeme neposredno prije brisanja
* Snimka od prije 3 tjedna obnavlja se pod novim nazivom, uz produkcijsku bazu. Koliko to traje, ovisi o njezinoj veličini

### 3. **Potpuni oporavak**
* Obnovljena kopija još sadrži izbrisane retke. Mehmet ih kopira natrag u produkcijsku bazu
* Obnova ne vraća tajne pohranjene u sustavu Rediacc. Mehmet one koje kopija treba ponovno postavlja naredbom `rdc repo secret set`

## Rezultat

* Izbrisani su redci **ponovno u produkcijskoj bazi**
* Produkcijska je baza tijekom obnove **nastavila raditi**
* Svaka je satna snimka spremila **samo podatke koji su se promijenili**
