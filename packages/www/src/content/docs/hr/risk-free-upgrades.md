---
title: Nadogradnje bez rizika
description: Ispitajte nadogradnje baza podataka bez rizika pomoću trenutačnih forkova, zakazanih sigurnosnih kopija i promicanja.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: hr
sourceHash: "723b6fe2c2aba9e6"
---

> **Ispitajte sve. Ne riskirajte ništa. Nadograđujte s povjerenjem.**

Kratka napomena: Rediacc još nema kupaca u produkciji. Ovo je primjer upotrebe koji pokazuje kako arhitektura u praksi rješava ovakvu situaciju, a ne studija slučaja iz stvarne primjene. Za takvu veličinu potrebna je Enterprise narudžba koja je dopušta: bez nje aplikacija može sadržavati do 1 TB.

**Krizni scenarij:** Tijekom nadogradnje baze podataka dogodila se **neočekivana pogreška** koja je onemogućila i povratak na staru verziju i prelazak na novu. Kupci nisu mogli pristupiti sustavima, a više od 5000 zaposlenika nije moglo raditi. Jedini izlaz bila je potpuna obnova sustava, na koju su inženjeri potrošili sate dok je poslovanje stajalo.

## Problem

Mehmet upravlja produkcijskim bazama podataka koje njegov tim ne smije isključiti. Danas nadograđuje **PostgreSQL bazu od 100 TB s verzije 13 na 14**. Njegov plan:

1. **Napraviti sigurnosnu kopiju** → No zbog količine podataka sigurnosno kopiranje traje **nekoliko dana**
2. **Provesti nadogradnju tijekom vikenda** → Odjelima je najavljen prekid rada u **subotu od 01:00 do 05:00**

## Posljedice krize

* Tijekom nadogradnje događa se **neočekivana pogreška**
* Baza podataka **ne može se ni vratiti na staru verziju ni prijeći na novu**
* Ni vanjski timovi za podršku ne mogu riješiti problem

**Posljedice:**
* Kupci **ne mogu pristupiti sustavima za plaćanje i narudžbe**
* Zaposlenici organizacije (**više od 5000 ljudi**) ne mogu raditi
* Počinju **gubitak ugleda** i sve više pritužbi

**Privremeno rješenje:**
* Posljednja sigurnosna kopija učitava se na **novi poslužitelj** → **Trošak hardvera se udvostručuje**
* Podaci od četvrtka i petka postoje **samo u produkcijskom okruženju**, pa dolazi do gubitka podataka
* Nastaju **dvije baze podataka različitih verzija** → Nedosljednosti se gomilaju

## Rješenje uz Rediacc

Evo što se mijenja uz Rediacc:

![Nadogradnje bez rizika](/img/risk-free-upgrades.svg)

### 1. **Trenutačno kloniranje**
* **Klon baze podataka od 100 TB nastaje u nekoliko sekundi**
* Probne nadogradnje provode se **bez utjecaja na produkcijski sustav**

### 2. **Zakazane sigurnosne kopije**
* [Strategija sigurnosnog kopiranja](/hr/docs/backup-restore-schedules) koja se izvodi svaki sat čuva točku obnove za svaki sat, a svako izvođenje prenosi samo promijenjene ćelije
* Neuspjeli korak u probi ponavlja se na novom forku; sigurnosne kopije točke su obnove za produkcijski sustav, a ne zapis o tome koji korak nije uspio

### 3. **Promicanje**
* Ako nadogradnja na forku ne uspije, **produkcijsko okruženje nije pogođeno**
* Ako uspije, `rdc repo promote` postavlja podatke forka pod identitet produkcijskog repozitorija, a stare podatke zadržava kao fork za sigurnosnu kopiju, pa se promicanjem tog forka sve vraća
* Promicanje zaustavlja oba repozitorija radi zamjene, a podaci zapisani u produkcijski sustav nakon forka nisu u promaknutim podacima, osim ako se nadogradnja ponovi na produkcijskom repozitoriju ili se zapisivanje prethodno zamrzne (`rdc repo freeze`)

## Rezultat

**Ušteda vremena i novca:**
* Potpuna kopija za probu nastala je za **nekoliko sekundi umjesto sigurnosnog kopiranja koje traje danima**; prva sigurnosna kopija od 100 TB i dalje traje koliko i prijenos

**Nadogradnja bez rizika:**
* Pogreške su najprije otkrivene na forku, **prije ikakve promjene u produkcijskom sustavu**

**Kratak, planiran zastoj:**
* Jedini prekid rada je zaustavljanje i zamjena pri promicanju, umjesto termina tijekom vikenda
