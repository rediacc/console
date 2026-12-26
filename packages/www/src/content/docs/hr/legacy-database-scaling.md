---
title: Skaliranje naslijeđenih baza podataka
description: "Skalirajte naslijeđene baze podataka bez migracije redovitim kopiranjem podataka na druge poslužitelje i raspodjelom upita za čitanje."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: hr
sourceHash: "2655892f756dd63a"
---

> **Koči vas naslijeđena baza podataka. Oslobodite se, a da je ne razbijete.**

**Napomena:** Ovo je **primjer upotrebe** koji pokazuje kako Rediacc može riješiti ovaj problem. Rediacc je startup, a ovi su scenariji moguće primjene, a ne dovršene studije slučaja.

**Krizni scenarij:** Iako su poslužitelji pomoću sustava Kubernetes skalirani 10 puta, performanse su se poboljšale samo 2 puta. Kupci su se žalili na spore upite, troškovi su rasli bez zadovoljavajućih rezultata, a ugled je bio ugrožen.

## Problem

Usluge organizacije u oblaku **jedva su stizale odgovarati na zahtjeve**. Kao rješenje, tim za razvoj softvera:
* Proveo je **horizontalno skaliranje uz Kubernetes** i **povećao broj poslužitelja 10 puta**
* Performanse su se pritom poboljšale **samo 2 puta**

**Otkrivanje uskog grla:**
* Utvrđeno je da je izvor problema **naslijeđena baza podataka koja se ne može skalirati**
* Baza nije mogla raditi raspodijeljeno kao u suvremenim arhitekturama

**Dilema:**
* Prelazak na suvremenu bazu podataka **mogao bi trajati godinama** → Zahtijevao je prepisivanje koda, migraciju podataka i testiranje
* Trošak i gubitak vremena bili su neprihvatljivi

## Posljedice krize

* Kupci se žale na **spore upite**
* Troškovi poslužitelja rastu, ali **performanse ne zadovoljavaju**
* Na konkurentnom tržištu raste rizik od **gubitka ugleda**

## Rješenje uz Rediacc

Sistemski inženjer Yüksel koristi značajku sustava Rediacc za sigurnosno kopiranje na druge strojeve:

![Skaliranje naslijeđene baze podataka](/img/legacy-scaling.svg)

### 1. **Redovite kopije podataka**
* Promjene u naslijeđenoj bazi prenosile su se na druge poslužitelje **u razmacima od 10–15 minuta**
* Prenose se **samo promijenjeni podaci**, a ne cijela baza

### 2. **Raspodjela upita**
* Upiti za čitanje **raspodijeljeni su na više strojeva**. U klasteru ih raspodjeljuje Rediacc. Na pojedinačnim poslužiteljima aplikacija ih mora slati onamo
* Operacije pisanja zadržane su **u glavnoj bazi** radi konzistentnosti

### 3. **Skaliranje uz nizak trošak**
* Naslijeđena baza podataka dobila je podršku dodatnih poslužitelja **bez ikakve izmjene**
* Nije trebalo kupovati novi hardver → **Poslužitelji u oblaku unajmljivali su se po satu** radi optimizacije troškova

## Rezultat

**Povećanje performansi:**
* Upiti za čitanje raspoređeni su na nekoliko poslužitelja, pa glavna baza ima manje upita na koje odgovara
* Po potrebi se može dodati još poslužitelja za upite za čitanje

**Kontrola troškova:**
* Naslijeđeni sustav nije trebalo pisati iznova → **Sačuvana su financijska sredstva**

**Dobitak vremena:**
* Nije potrebno ni prepisivanje ni prelazak na drugu bazu podataka
* Kopije su stare do 15 minuta. To odgovara izvješćima i pretraživanjima, ali ne i upitima kojima trebaju najnoviji podaci
