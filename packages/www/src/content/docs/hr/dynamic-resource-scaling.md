---
title: Dinamičko skaliranje resursa
description: Izgradite arhitekturu u oblaku s neograničenom fleksibilnošću za treniranje AI modela i dinamička radna opterećenja.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: hr
sourceHash: "ba3896538af7b133"
---

> **Je li vaša arhitektura u oblaku kruta? Gradite uz neograničenu fleksibilnost.**

**Napomena:** Ovo je **primjer upotrebe** koji pokazuje kako Rediacc može riješiti ovaj problem. Rediacc je startup, a ovi su scenariji moguće primjene, a ne dovršene studije slučaja.

**Krizni scenarij:** Vrijeme treniranja AI modela **produljilo se 2-3 puta**, što je uzrokovalo kašnjenje projekata. Inženjeri su čekajući resurse znatno gubili na produktivnosti, što je ugrožavalo konkurentsku prednost organizacije.

## Problem

Programeri u organizaciji imaju problema s performansama **vlastitih** poslužitelja koje koriste za **treniranje AI modela**:
* Tijekom **radnog vremena** (08:00-17:00) zahtjevi prema poslužiteljima dosežu 99 % kapaciteta
* Treniranje traži mnogo procesorske snage, a hardver za to **nije dovoljan**

**Potraga za rješenjem:**
* Trošak nadogradnje poslužitelja **ne smatra se prikladnim** zbog **korištenja od 6-7 sati dnevno**
* Iako se razmatra prelazak u oblak, prepreke su **trošak prijenosa podataka** i **poteškoće sa sinkronizacijom**

## Posljedice krize

* Vrijeme treniranja AI modela **produljuje se 2-3 puta**, projekti kasne
* Inženjeri čekajući resurse **gube na produktivnosti**
* Organizaciji prijeti **postupan gubitak konkurentske prednosti**

## Rješenje uz Rediacc

Sistemski inženjer Yüksel uz Rediacc razvija **hibridni model**:

![Hibridno skaliranje u oblaku](/img/hybrid-cloud-scaling.svg)

### 1. **Trenutačni prelazak u oblak**
* Tijekom radnog vremena usluge s vlastitih poslužitelja kloniraju se u oblak **sa svim podacima i konfiguracijama**

### 2. **Dinamičko skaliranje**
* U oblaku se unajmljuje **onoliko poslužitelja koliko treniranje AI modela traži**
* Procesorska snaga raste s brojem unajmljenih poslužitelja

### 3. **Noćna sinkronizacija**
* Na kraju radnog dana tim **povlači kopiju iz oblaka natrag** na vlastitu infrastrukturu
* Inženjeri koji rade noću nastavljaju posao s **ažurnim podacima**

## Rezultat

**Prednost u troškovima:**
* Poslužitelji u oblaku unajmljuju se **po satu**, samo dok su potrebni
* **Nestala je** potreba za nadogradnjom vlastitih poslužitelja

**Veće performanse:**
* Treniranje se izvodi na unajmljenim poslužiteljima i više ne čeka vlastite
* Inženjeri tijekom radnog vremena više ne čekaju slobodan poslužitelj

**Fleksibilan rad:**
* Povučena kopija zamjenjuje onu na vlastitoj infrastrukturi, pa se radi samo na **jednoj strani istodobno**
* Noćna smjena radi sa **stanjem posljednjeg povlačenja**
