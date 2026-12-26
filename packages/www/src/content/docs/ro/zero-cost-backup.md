---
title: "Backupuri care copiază doar ce s-a schimbat"
description: "Faceți zilnic backup unei baze de date mari și stocați numai datele modificate de la ultima execuție."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: ro
sourceHash: "c81d9aebd85c1470"
---

> **Faceți backup în fiecare zi, copiați doar ce s-a schimbat.**

**Notă:** Acesta este un **exemplu de utilizare** care arată cum face Rediacc backup unei baze de date mari. Suntem un startup care nu are încă clienți plătitori, așa că priviți-l ca pe un scenariu pentru care am proiectat produsul, nu ca pe un studiu de caz încheiat. O asemenea dimensiune necesită o comandă Enterprise care o permite: fără ea, o aplicație poate avea cel mult 1 TB.

## Problema

Mehmet răspunde de DevOps într-o companie de comerț electronic. Echipa face zilnic o **copie completă** a bazei sale de date de 10 TB.

**Unde eșuează abordarea veche:**
* Fiecare copie completă citește, trimite și stochează **din nou toți cei 10 TB**
* Stocarea se umple, deși de la o zi la alta se schimbă puțin
* O copie durează ore și intră în timpul de lucru

## Efectele crizei

* Costurile de stocare au devenit **nesustenabile** pentru bugetul IT
* Ferestrele de backup au depășit timpul de mentenanță disponibil
* Performanța sistemului scădea în timpul operațiunilor de backup
* Riscul de pierdere a datelor crescuse din cauza backupurilor incomplete

## Soluția Rediacc

Mehmet a descoperit Rediacc. Cu el:

![Diagrama backupului](/img/backup-optimization.svg)

### Tehnologie inteligentă de backup
* Fiecare backup poate fi restaurat ca un **backup complet**, dar fizic se stochează numai **datele modificate**
* De exemplu, dacă într-o bază de date de 10 TB sunt **în medie 100 GB de modificări pe zi**, sistemul **înregistrează numai acei 100 GB**
* Fiecare instantaneu **se restaurează direct**, fără un lanț de incremente. Secretele stocate în Rediacc nu revin odată cu el și se setează din nou cu `rdc repo secret set`

### Avantaje principale

**1. Economii de costuri**
* Cu **100 GB** de modificări zilnice, o lună de backupuri zilnice adaugă **aproximativ 3 TB** la primii 10 TB, în loc de **300 TB** de copii complete zilnice

**2. Funcționează cu orice set de tehnologii**
* Rediacc face backup la întregul disc al unui depozit, așa că funcționează cu orice bază de date care rulează acolo, de exemplu **MySQL, PostgreSQL, MongoDB** sau SQL Server
* Nu este nevoie de **cunoștințe separate** pentru sisteme diferite

**3. Cicluri mai rapide, mai puțin hardware**
* Backupurile următoare încarcă numai ce s-a schimbat, deci durează mai puțin decât primul
* În acest exemplu, fiecare backup ulterior copiază **cu 99% mai puține date** decât o copie completă (100 GB în loc de 10 TB)

## Rezultatul

Cu Rediacc, echipa:
* Stochează **aproximativ 13 TB** după o lună în acest exemplu, în loc de 300 TB
* A standardizat procesele de backup și restaurare
* Și-a acoperit toate nevoile cu **o singură soluție** pentru diferite sisteme de baze de date
