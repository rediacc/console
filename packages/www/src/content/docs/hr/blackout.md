---
title: Kontinuitet bankovnog poslovanja tijekom nestanka struje
description: Održite bankovne operacije tijekom nestanaka struje zrcaljenjem podataka na drugi kontinent.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: hr
sourceHash: "deb68d9e91d5ad5a"
---

> **Kad se svjetla ugase, vaše poslovanje radi dalje.**

**Napomena:** Ovo je **primjer upotrebe** koji pokazuje kako Rediacc može riješiti ovaj problem. Rediacc je startup, a ovi su scenariji moguće primjene, a ne dovršene studije slučaja.

**Krizni scenarij:** Velik nestanak struje pogodio je 28. travnja 2025. Španjolsku i Portugal nakon naglog porasta napona u španjolskoj mreži. Nestanak struje srušio je ključnu IT infrastrukturu, pa su velike banke i tehnološke tvrtke izgubile pristup svojim sustavima.

## Problem

Pirenejska elektroenergetska mreža doživjela je katastrofalan lančani ispad:

* **Napon u mreži porastao je** brzo i nekontrolirano
* Elektrane, većinom u Španjolskoj, **isključivale su se jedna za drugom**
* Španjolska i Portugal postali su **električki izolirani** od europske mreže

**Posljedice za poduzeća:**
* Podatkovni centri diljem Španjolske **odmah su ostali bez struje**
* Pričuvni generatori na nekoliko se lokacija nisu pokrenuli zbog kvarova upravljačkih sustava
* Bankovni sustavi prestali su raditi, što je onemogućilo transakcije u cijeloj zemlji

**Izazovi za IT infrastrukturu:**
* **Lokalni sustavi sigurnosnih kopija** bili su neučinkoviti jer su se nalazili u istoj pogođenoj regiji
* **Postupci za hitni oporavak** oslanjali su se na lokalni pristup fizičkim poslužiteljima
* **Planovi kontinuiteta poslovanja** nisu predviđali nestanak struje u cijeloj zemlji dulji od 4 sata

## Posljedice krize

Prekid IT usluga imao je ove posljedice:
* **Financijske transakcije kasnile su** diljem zemlje
* Ključni poslovni podaci satima su bili nedostupni
* Velike platforme za e-trgovinu potpuno su prestale raditi
* Sustavi korisničke podrške zakazali su u više djelatnosti

## Rješenje uz Rediacc

Ovako bi se banka mogla pripremiti s drugom lokacijom na drugom kontinentu:

![Kontinuitet bankovnog poslovanja tijekom nestanka struje](/img/blackout-continuity.svg)

### 1. **Interkontinentalno zrcaljenje podataka**
* Kopije temeljnih bankovnih baza podataka šalju se u podatkovne centre u Sjedinjenim Državama **prema rasporedu**
* Svaka je kopija stara onoliko koliko i njezino zadnje pokretanje. Kasnije promjene nisu u njoj

### 2. **Neometan prijelaz rada**
* Kad španjolski poslužitelji ostanu bez struje, tim **pokreće kopije** na poslužiteljima u SAD-u i na njih usmjerava domenu
* Klijenti osjećaju prekid dok se kopije ne pokrenu i domena ne prebaci

### 3. **Nastavak usluga na daljinu**
* Pozivni centri u nepogođenim zemljama mogli bi pristupati repliciranim sustavima i dalje pomagati klijentima
* Aplikacije za mobilno bankarstvo ostale bi funkcionalne povezivanjem s alternativnim podatkovnim centrima

## Mogući ishod

**Kontinuitet poslovanja:**
* Banka s kopijom u drugoj regiji može ponovno posluživati klijente dok lokalne struje još nema

**Kontinuitet usluge:**
* Mogla bi i dalje obrađivati transakcije, dok institucije bez druge regije to ne bi mogle

**Financijska zaštita:**
* Izbjegla bi gubitke zbog neuspjelih transakcija, koji rastu sa svakim satom u kojem platni sustav ne radi
* Promjene nastale nakon zadnje kopije ostaju na španjolskim poslužiteljima dok se struja ne vrati

