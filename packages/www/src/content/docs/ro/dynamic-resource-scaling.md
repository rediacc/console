---
title: Scalare dinamică a resurselor
description: Construiți o arhitectură cloud cu flexibilitate fără limite pentru antrenarea AI și sarcini de lucru dinamice.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: ro
sourceHash: "ba3896538af7b133"
---

> **Arhitectura dumneavoastră cloud este rigidă? Construiți cu flexibilitate fără limite.**

**Notă:** Acesta este un **exemplu de caz de utilizare** care arată cum poate Rediacc să rezolve această problemă. Rediacc este un startup, iar aceste scenarii sunt aplicații posibile, nu studii de caz finalizate.

**Scenariu de criză:** Timpii de antrenare AI **s-au prelungit de 2-3 ori**, ceea ce a întârziat proiectele. Inginerii au pierdut mult din productivitate în așteptarea resurselor, ceea ce a pus în pericol avantajul competitiv al organizației.

## Problema

Inginerii software ai organizației întâmpină probleme de performanță cu serverele **on-premise** folosite pentru **antrenarea modelelor AI**:
* În **orele de program** (08:00-17:00), cererile către servere ajung la 99% din capacitate
* Antrenarea cere multă putere de procesare, iar hardware-ul **nu este suficient** pentru ea

**Căutarea unei soluții:**
* Costul modernizării serverelor **nu este considerat justificat** pentru **o folosire de 6-7 ore pe zi**
* Deși se ia în calcul migrarea în cloud, **costul transferului de date** și **dificultățile de sincronizare** sunt obstacole

## Impactul crizei

* Timpii de antrenare AI **se prelungesc de 2-3 ori**, proiectele întârzie
* Inginerii **pierd din productivitate** în așteptarea resurselor
* Organizația riscă să își **piardă treptat avantajul competitiv**

## Soluția Rediacc

Inginerul de sisteme Yüksel dezvoltă cu Rediacc **un model hibrid**:

![Scalare în cloud hibrid](/img/hybrid-cloud-scaling.svg)

### 1. **Migrare instantanee în cloud**
* În orele de program, serviciile on-premise sunt clonate în cloud **cu toate datele și configurațiile**

### 2. **Scalare dinamică**
* Serverele din mediul cloud se închiriază **atât cât este nevoie pentru antrenarea AI**
* Puterea de procesare crește odată cu numărul serverelor închiriate

### 3. **Sincronizare nocturnă**
* La sfârșitul zilei de lucru, echipa **aduce copia din cloud înapoi** în mediul on-premise
* Inginerii care lucrează noaptea își continuă activitatea cu **date actualizate**

## Rezultatul

**Avantaj de cost:**
* Serverele cloud se închiriază **cu ora**, numai cât este nevoie de ele
* Nevoia de a moderniza serverele on-premise **a dispărut**

**Creșterea performanței:**
* Antrenarea rulează pe servere închiriate și nu mai așteaptă serverele on-premise
* Inginerii nu mai așteaptă un server liber în orele de program

**Lucru flexibil:**
* Copia adusă înapoi o înlocuiește pe cea on-premise, așa că se lucrează pe **o singură parte odată**
* Tura de noapte lucrează cu **starea de la ultimul pull**
