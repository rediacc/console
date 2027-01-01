---
title: Scalarea bazelor de date vechi
description: "Scalați bazele de date vechi fără migrare, copiind regulat datele pe alte servere și distribuind interogările de citire."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: ro
sourceHash: "2655892f756dd63a"
---

> **Baza de date veche vă ține pe loc. Eliberați-vă fără să o stricați.**

**Notă:** Acesta este un **exemplu de caz de utilizare** care arată cum poate Rediacc să rezolve această problemă. Rediacc este un startup, iar aceste scenarii sunt aplicații posibile, nu studii de caz finalizate.

**Scenariu de criză:** Deși numărul de servere a crescut de 10 ori cu Kubernetes, performanța a crescut doar de 2 ori. Clienții se plângeau de interogări lente, costurile creșteau fără rezultate satisfăcătoare, iar reputația era în pericol.

## Problema

Serviciile organizației din mediul cloud **răspundeau cu greu**. Ca soluție, echipa de software:
* A făcut **scalare orizontală cu Kubernetes** și **a mărit de 10 ori numărul de servere**
* A constatat că performanța a crescut **doar de 2 ori**

**Identificarea blocajului:**
* S-a înțeles că sursa problemei era o **bază de date veche care nu putea fi scalată**
* Baza de date nu putea funcționa distribuit, ca în arhitecturile moderne

**Dilema:**
* Migrarea la o bază de date modernă **putea dura ani** → Presupunea rescrierea codului, migrarea datelor și procese de testare
* Costul și pierderea de timp erau inacceptabile

## Impactul crizei

* Clienții se plâng din cauza **interogărilor lente**
* Costurile cu serverele cresc, dar **performanța nu este satisfăcătoare**
* Într-o piață competitivă crește riscul de **pierdere a reputației**

## Soluția Rediacc

Inginerul de sisteme Yüksel folosește funcția de backup încrucișat a Rediacc:

![Scalarea unei baze de date vechi](/img/legacy-scaling.svg)

### 1. **Copii regulate ale datelor**
* Modificările din baza de date veche au fost transferate pe alte servere **la intervale de 10-15 minute**
* Se transferă **doar datele modificate**, nu întreaga bază de date

### 2. **Distribuirea interogărilor**
* Interogările de citire au fost **distribuite pe mai multe sisteme**. Într-un cluster, Rediacc le distribuie. Pe servere individuale, aplicația trebuie să le trimită acolo
* Operațiile de scriere au rămas **în baza de date principală**, pentru a asigura consistența

### 3. **Scalare cu costuri reduse**
* Baza de date veche a fost susținută cu servere suplimentare **fără a fi modificată**
* Nu a fost nevoie de hardware nou → **Serverele cloud au fost închiriate cu ora** pentru optimizarea costurilor

## Rezultat

**Creșterea performanței:**
* Interogările de citire sunt împărțite pe mai multe servere, deci baza de date principală are mai puține de rezolvat
* Se pot adăuga, la nevoie, mai multe servere pentru interogările de citire

**Controlul costurilor:**
* Sistemul vechi nu a trebuit rescris → **Resursele financiare au fost păstrate**

**Câștig de timp:**
* Nu este nevoie nici de rescriere, nici de mutare pe altă bază de date
* Copiile au o vechime de până la 15 minute. Sunt potrivite pentru rapoarte și căutări, nu pentru interogări care au nevoie de cele mai noi date
