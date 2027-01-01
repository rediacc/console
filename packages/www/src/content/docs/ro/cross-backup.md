---
title: "Strategie de backup încrucișat"
description: "Backupul dumneavoastră dispare în clipa în care cade sistemul pe care se află. Rediacc replică instantaneele pe un sistem separat, ca defectarea unui singur disc să nu ia totul cu ea."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: ro
sourceHash: "f117f85c835ef55c"
---

> **Când se produce un dezastru, datele dumneavoastră vor supraviețui? Păstrați o copie pe alt sistem.**

**Notă:** Acesta este un **exemplu de utilizare** care arată cum poate Rediacc să rezolve această problemă. Scenariile sunt aplicații posibile, nu studii de caz finalizate.

**Scenariu de criză:** Un apel de la un client scoate la iveală întreruperea: **defectarea discului**. Ultimul backup de pe serverul de backup la distanță avea **3 săptămâni**. Săptămâni de date, pierdute.

## Problema

Să țineți singurul backup pe același sistem cu datele pe care le protejează nu este o strategie. Un singur eveniment le poate distruge pe amândouă:
* Defecțiuni hardware
* Atacuri cibernetice
* Dezastre fizice precum război, cutremur, incendiu, inundație
* O greșeală care șterge întregul sistem

**În căutarea unei soluții:**
* Se decide un backup al celor 20 TB de date pe **un server la distanță**
* Totuși, o copie completă prin metodele tradiționale durează **2 săptămâni** și ocupă toată conexiunea

## Impactul crizei

După un apel de la un client:
* Se observă că **serviciile nu funcționează**
* Se detectează **defectarea unui disc**
* La verificarea serverului de backup la distanță se constată că **ultimul backup a fost făcut acum 3 săptămâni**

**Rezultate:**
* Încercările de recuperare manuală a discului **eșuează**
* Din cauza pierderii a 3 săptămâni de date, **contractele cu clienții sunt anulate**
* **Reputația organizației este grav afectată**

## Soluția Rediacc

![Strategie de backup încrucișat](/img/cross-backup.svg)

### 1. **Primul backup**
* Primul transfer al celor 20 TB de date pe un server la distanță durează 2 săptămâni

### 2. **Backupuri încrucișate din oră în oră**
* În fiecare oră, copia de pe celălalt sistem este adusă **la zi**, dar se transferă **doar datele modificate**

### 3. **Pregătirea pentru scenarii de dezastru**
* Backupul se poate face chiar și pe servere de pe **alt continent**
* Dacă sistemul principal cade, copia de la ultima execuție orară poate fi pornită pe celălalt sistem

## Rezultatul

**Economie de timp:**
* După primul transfer, fiecare execuție trimite **doar datele modificate**, nu din nou cele 20 TB
* O defecțiune poate duce la pierderea modificărilor de după ultima execuție, **până la 1 oră** atunci când execuțiile se termină la timp

**Reducerea costurilor:**
* Fiecare execuție orară folosește doar lățimea de bandă de care au nevoie modificările

**Continuitatea activității:**
* Dacă serverul principal cade, copia pornește pe al doilea server. Cât durează depinde de aplicație
