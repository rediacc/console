---
title: "Sigurnosne kopije koje kopiraju samo promjene"
description: "Svaki dan sigurnosno kopirajte veliku bazu podataka i pohranite samo podatke koji su se promijenili od zadnjeg pokretanja."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: hr
sourceHash: "c81d9aebd85c1470"
---

> **Sigurnosna kopija svaki dan, a kopira se samo ono što se promijenilo.**

**Napomena:** Ovo je **primjer upotrebe** koji pokazuje kako Rediacc sigurnosno kopira veliku bazu podataka. Mi smo startup koji još nema kupaca koji plaćaju, stoga ovo shvatite kao scenarij za koji smo proizvod osmislili, a ne kao dovršenu studiju slučaja. Za takvu veličinu potrebna je Enterprise narudžba koja je dopušta: bez nje aplikacija može sadržavati do 1 TB.

## Problem

Mehmet vodi DevOps u tvrtki za e-trgovinu. Tim svaki dan radi **potpunu kopiju** svoje baze podataka od 10 TB.

**Gdje stari pristup zakazuje:**
* Svaka potpuna kopija ponovno čita, šalje i pohranjuje **svih 10 TB**
* Pohrana se puni, iako se iz dana u dan malo toga mijenja
* Kopiranje traje satima i zalazi u radno vrijeme

## Posljedice

* Troškovi pohrane postali su **neodrživi** za IT proračun
* Vrijeme potrebno za sigurnosno kopiranje premašilo je dostupna razdoblja održavanja
* Rad sustava usporavao se tijekom sigurnosnog kopiranja
* Rizik od gubitka podataka povećao se zbog nepotpunih sigurnosnih kopija

## Rješenje uz Rediacc

Mehmet je pronašao Rediacc. S njim:

![Dijagram sigurnosnog kopiranja](/img/backup-optimization.svg)

### Pametna tehnologija sigurnosnog kopiranja
* Svaka se kopija može obnoviti kao **potpuna sigurnosna kopija**, ali fizički se pohranjuju samo **promijenjeni podaci**
* Primjerice, ako se u bazi podataka od 10 TB **prosječno dnevno promijeni 100 GB**, sustav **bilježi samo tih 100 GB**
* Svaka snimka stanja **obnavlja se izravno**, bez lanca inkremenata. Tajne pohranjene u sustavu Rediacc ne vraćaju se s njom i ponovno se postavljaju naredbom `rdc repo secret set`

### Glavne prednosti

**1. Ušteda troškova**
* Uz **100 GB** dnevnih promjena mjesec dnevnih sigurnosnih kopija dodaje **oko 3 TB** na prvih 10 TB, umjesto **300 TB** dnevnih potpunih kopija

**2. Radi s bilo kojim skupom tehnologija**
* Rediacc sigurnosno kopira cijeli disk repozitorija, pa radi sa svakom bazom podataka koja ondje radi, primjerice **MySQL, PostgreSQL, MongoDB** ili SQL Server
* Nije potrebno **posebno znanje** za različite sustave

**3. Brži ciklusi, manje hardvera**
* Kasnije sigurnosne kopije prenose samo ono što se promijenilo, pa traju kraće od prve
* U ovom primjeru svaka kasnija sigurnosna kopija kopira **99 % manje podataka** od potpune kopije (100 GB umjesto 10 TB)

## Rezultat

Uz Rediacc tim:
* U ovom primjeru nakon mjesec dana pohranjuje **oko 13 TB**, umjesto 300 TB
* Standardizirao je postupke sigurnosnog kopiranja i obnove
* Sve svoje potrebe za različite sustave baza podataka pokrio je **jednim rješenjem**
