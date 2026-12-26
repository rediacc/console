---
title: Actualizări fără risc
description: Testați fără risc actualizările de baze de date cu forkuri instantanee, backupuri programate și promovare.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: ro
sourceHash: "723b6fe2c2aba9e6"
---

> **Testați totul. Nu riscați nimic. Actualizați cu încredere.**

O scurtă notă: Rediacc nu are încă niciun client în producție. Acesta este un exemplu de caz de utilizare care arată cum gestionează arhitectura, în practică, acest scenariu, nu un studiu de caz dintr-o implementare reală. O asemenea dimensiune necesită o comandă Enterprise care o permite: fără ea, o aplicație poate avea cel mult 1 TB.

**Scenariu de criză:** În timpul actualizării unei baze de date a apărut o **eroare neașteptată** care a împiedicat atât revenirea la versiunea veche, cât și trecerea la cea nouă. Clienții nu au putut accesa sistemele, iar peste 5000 de angajați nu au putut lucra. Singura ieșire a fost restaurarea completă a sistemului, care a costat ore de muncă ale inginerilor cât timp firma era offline.

## Problema

Mehmet administrează baze de date de producție pe care echipa lui nu își permite să le scoată din funcțiune. Astăzi actualizează o **bază de date PostgreSQL de 100 TB de la versiunea 13 la 14**. Planul lui:

1. **Să facă un backup** → Însă backupul durează **câteva zile** din cauza volumului de date
2. **Să facă actualizarea în weekend** → Departamentele sunt anunțate de o întrerupere **sâmbătă, între 01:00 și 05:00**

## Impactul crizei

* În timpul actualizării apare o **eroare neașteptată**
* Baza de date **nu poate nici reveni la versiunea veche, nici trece la versiunea nouă**
* Nici echipele de asistență externe nu pot rezolva problema

**Efecte:**
* Clienții **nu pot accesa sistemele de plată și de comenzi**
* Angajații organizației (**peste 5000 de persoane**) nu pot lucra
* Încep **pierderea reputației** și înmulțirea reclamațiilor

**Soluție temporară:**
* Ultimul backup este încărcat pe **un server nou** → **Costul hardware se dublează**
* Datele de joi și vineri există **numai în mediul de producție**, așa că se pierd date
* Se creează **două baze de date cu versiuni diferite** → Inconsecvențele cresc

## Soluția Rediacc

Iată ce se schimbă cu Rediacc:

![Actualizări fără risc](/img/risk-free-upgrades.svg)

### 1. **Clonare instantanee**
* O **clonă a bazei de date de 100 TB este creată în câteva secunde**
* Testele de actualizare se fac **fără a afecta sistemul în producție**

### 2. **Backupuri programate**
* O [strategie de backup](/ro/docs/backup-restore-schedules) orară păstrează un punct de restaurare pentru fiecare oră, iar fiecare execuție încarcă numai celulele modificate
* Un pas eșuat din repetiție se reia pe un fork nou; backupurile sunt punctele de restaurare pentru sistemul în producție, nu o evidență a pasului care a eșuat

### 3. **Promovare**
* Dacă actualizarea eșuează pe fork, **mediul de producție nu este afectat**
* Dacă reușește, `rdc repo promote` pune datele forkului sub identitatea depozitului din producție și păstrează datele vechi ca fork de backup, astfel încât promovarea acelui fork face revenirea
* Promovarea oprește ambele depozite pe durata schimbului, iar scrierile făcute de sistemul în producție după crearea forkului nu se află în datele promovate, decât dacă actualizarea se repetă pe depozitul de producție sau dacă scrierile sunt înghețate mai întâi (`rdc repo freeze`)

## Rezultatul

**Economii de timp și de costuri:**
* O copie completă pentru repetiție a durat **secunde, în loc de un backup de mai multe zile**; primul backup de 100 TB durează în continuare cât încărcarea

**Actualizare fără risc:**
* Erorile au fost găsite mai întâi pe fork, **înainte de a atinge sistemul în producție**

**Indisponibilitate scurtă și planificată:**
* Singura întrerupere este oprirea și schimbul din timpul promovării, în locul unei ferestre de weekend
