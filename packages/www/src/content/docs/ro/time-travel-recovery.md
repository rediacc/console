---
title: Recuperare cu întoarcere în timp
description: "Recuperați date șterse cu săptămâni în urmă din instantaneele depozitului, chiar și după ce backupurile obișnuite nu le mai conțin."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: ro
sourceHash: "e627d20115d988d3"
---

> **Când alții pierd date pentru totdeauna, dumneavoastră vă puteți întoarce în timp.**

**Notă:** Acesta este un **exemplu de caz de utilizare** care arată cum abordează Rediacc acest tip de problemă. Rediacc este un startup. Acestea sunt scenarii realiste pentru care este construit produsul, nu studii de caz finalizate.

**Scenariu de criză:** Un nou angajat **a șters din greșeală** rânduri esențiale din baza de date de producție acum 3 săptămâni. Sistemul de backup păstrează numai 2 săptămâni de istoric. Într-o configurație obișnuită, acele date sunt pierdute.

## Problema

Mehmet administrează baza de date a unei mari platforme de comerț electronic. Într-o dimineață, clienții încep să se plângă că înregistrările comenzilor vechi **nu mai sunt vizibile**. El investighează. Un inginer nou angajat **ștersese din greșeală** rânduri esențiale din baza de date de producție cu 3 săptămâni în urmă, **conectându-se la baza de date de producție în loc de mediul de test**. Greșeala clasică. Orice administrator de baze de date fie a făcut-o, fie a văzut un angajat nou făcând-o.

**Sistemul de backup existent:**
* Backupurile complete se fac o dată pe săptămână
* **Backupurile incrementale** se înregistrează zilnic

**Dilema:** ștergerea s-a produs **înaintea celui mai vechi backup care se mai păstrează**, deci datele pierdute nu se află în niciun fișier de backup. Backupurile zilnice conțin **numai modificările din ultimele 2 săptămâni**, deci **rândurile șterse nu pot fi recuperate**.

## Impactul crizei

Din cauza datelor pierdute:
* Compania **nu poate procesa cererile de rambursare** ale clienților
* Apar neconcordanțe în sistemul de plăți
* Reclamațiile se răspândesc rapid pe rețelele sociale

**Rezultate:**
* Echipa de asistență pentru clienți este sub **presiune mare**
* Reputația organizației este **afectată rapid**
* Recuperarea manuală a datelor aduce înapoi **numai o parte din date**

**Dificultate suplimentară:**
* Pentru a reduce costurile de stocare, organizația păstrează **numai backupurile din ultimele 2 săptămâni**
* Datele șterse nu se află în **backupurile recente**

## Soluția Rediacc

Iată configurația de tip „mașină a timpului” pe care Mehmet o construiește cu Rediacc:

![Recuperare cu întoarcere în timp](/img/time-travel-recovery.svg)

### 1. **Instantanee**
* O strategie de backup face un instantaneu al depozitului în fiecare oră, iar o politică de păstrare le menține mai mult de 3 săptămâni
* Aceste instantanee acoperă și momentele de dinaintea ștergerii datelor

### 2. **Întoarcerea în timp**
* Mehmet alege un moment chiar înaintea ștergerii cu `rdc backup restore --at`
* Instantaneul de acum 3 săptămâni este restaurat sub un nume nou, alături de baza de date de producție. Cât durează depinde de dimensiunea lui

### 3. **Recuperare completă**
* Copia restaurată conține încă rândurile șterse. Mehmet le copiază înapoi în baza de date de producție
* O restaurare nu aduce înapoi secretele stocate în Rediacc. Mehmet le setează din nou pe cele de care are nevoie copia cu `rdc repo secret set`

## Rezultat

* Rândurile șterse sunt **din nou în baza de date de producție**
* Baza de date de producție **a continuat să ruleze** în timpul restaurării
* Fiecare instantaneu orar a stocat **numai datele care se modificaseră**
