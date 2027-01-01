---
title: Continuitate bancară în timpul unei pene de curent
description: Mențineți operațiunile bancare în timpul penelor de curent prin oglindirea intercontinentală a datelor.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: ro
sourceHash: "deb68d9e91d5ad5a"
---

> **Când se sting luminile, afacerea dumneavoastră rămâne în funcțiune.**

**Notă:** Acesta este un **exemplu de caz de utilizare** care arată cum poate Rediacc să rezolve această problemă. Rediacc este un startup, iar aceste scenarii sunt aplicații posibile, nu studii de caz finalizate.

**Scenariu de criză:** La 28 aprilie 2025, o pană de curent masivă a afectat Spania și Portugalia, după o creștere rapidă a tensiunii în rețeaua spaniolă. Pana a scos din funcțiune infrastructură IT critică, iar bănci mari și companii de tehnologie au pierdut accesul la sistemele lor.

## Problema

Rețeaua electrică iberică a trecut printr-o cascadă catastrofală de defecțiuni:

* **Tensiunea din rețea a crescut** rapid și necontrolat
* Centralele electrice, majoritatea din Spania, **s-au deconectat una după alta**
* Spania și Portugalia au fost **izolate electric** de rețeaua europeană

**Impactul asupra firmelor:**
* Centrele de date din toată Spania au rămas **imediat fără curent**
* În mai multe locații, generatoarele de rezervă nu au pornit din cauza defecțiunilor sistemelor de control
* Sistemele bancare au ieșit din funcțiune, blocând tranzacțiile în toată țara

**Probleme ale infrastructurii IT:**
* **Sistemele locale de backup** au fost inutile, deoarece se aflau în aceeași regiune afectată
* **Procedurile de recuperare de urgență** se bazau pe accesul local la serverele fizice
* **Planurile de continuitate a activității** nu luau în calcul o pană de curent la nivel național de peste 4 ore

## Impactul crizei

Întreruperea serviciilor IT a dus la:
* **Tranzacții financiare întârziate** în toată țara
* Date de afaceri critice inaccesibile timp de ore întregi
* Platforme mari de comerț electronic complet oprite
* Sisteme de relații cu clienții căzute în mai multe sectoare

## Soluția Rediacc

Iată cum s-ar putea pregăti o bancă, cu o a doua locație pe alt continent:

![Continuitate bancară în timpul unei pene de curent](/img/blackout-continuity.svg)

### 1. **Oglindire intercontinentală a datelor**
* Copii ale bazelor de date bancare principale ajung **după un program** în centre de date din Statele Unite
* Fiecare copie are vechimea ultimei execuții. Modificările ulterioare nu se află în ea

### 2. **Tranziție operațională fără sincope**
* Când serverele din Spania rămân fără curent, echipa **pornește copiile** pe serverele din SUA și îndreaptă domeniul către ele
* Clienții observă o întrerupere până când copiile rulează și domeniul este comutat

### 3. **Continuarea serviciilor de la distanță**
* Centrele de apeluri din țările neafectate ar putea accesa sistemele replicate și ar continua să ajute clienții
* Aplicațiile de mobile banking ar rămâne funcționale prin conectarea la centrele de date alternative

## Rezultat posibil

**Continuitatea activității:**
* O bancă cu o copie în altă regiune își poate servi din nou clienții cât timp pana de curent locală încă durează

**Continuitatea serviciilor:**
* Ar putea procesa în continuare tranzacții, în timp ce instituțiile fără o a doua regiune nu ar putea

**Protecție financiară:**
* Ar evita pierderile din tranzacții eșuate care se adună la fiecare oră în care un sistem de plăți este oprit
* Modificările făcute după ultima copie rămân pe serverele din Spania până la revenirea curentului

