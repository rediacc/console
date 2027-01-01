---
title: "Ograničenja i kvote"
description: "Referenca za ograničenja, najveće vrijednosti i kvote za Rediacc repozitorije, usluge, umrežavanje i pohranu."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: hr
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Ograničenja i kvote

Ova stranica okuplja ograničenja koja određuju postavljanje. Tri su čvrsta i ne mijenjaju se s hardverom: 61 usluga po repozitoriju, najmanje jezgra Linux 6.1 i Let's Encrypt ograničenje broja certifikata po domeni. Sve ostalo je fleksibilno i raste sa strojem. Brojke koje ovise o paketu (veličina repozitorija, korisnici, repozitoriji, hostirana pohrana sigurnosnih kopija) navedene su na [stranici s cijenama](/hr/pricing).

## Usluge po repozitoriju

Repozitorij istodobno izvodi najviše **61 uslugu**. Svaka usluga dobiva vlastitu privatnu IP adresu, a adresni blok repozitorija ima 61 mjesto. Dosezanje ograničenja obično upućuje na problem u arhitekturi: premjestite pomoćne (sidecar) spremnike i agente za nadzor u zaseban repozitorij ili smanjite broj zasebnih procesa.

## Repozitoriji i forkovi

Ne postoji čvrsta gornja granica broja repozitorija po stroju. Odlučuju disk, RAM i CPU:

| Resurs | Učinak |
|---|---|
| Disk | Svaki je repozitorij šifriran i pohranjen u pool spremišta podataka, i svi repozitoriji moraju stati u njega |
| RAM | Svaki pokrenuti repozitorij pokreće vlastiti Docker daemon i spremnike |
| CPU | Istodobne operacije pokretanja, sigurnosnog kopiranja i forkanja privremeno povećavaju opterećenje |

Na strojevima s 32 GB RAM-a i 500 GB pohrane obično radi 100 ili više repozitorija. Ni za forkove nema ograničenja. Fork dijeli nepromijenjene podatke sa svojim izvornikom, ima vlastite adrese i Docker daemon, a disk troši samo za podatke zapisane nakon stvaranja.

## Spremište podataka i veličina repozitorija

Spremište podataka je pool stalne veličine koji se stvara pri postavljanju stroja. Nikada ne raste samo od sebe.

- Preporučeni je minimum 50 GB, a maksimum je veličina diska.
- [Povećajte pool](/hr/docs/setup-datastore#grow-a-datastore) ručno. Onaj iz postavljanja stroja raste dok je u upotrebi, a dodatni lokalni dok ne radi.
- Pool zahtijeva **jezgra Linux 6.1 ili novija**.

Svaki repozitorij ima najveću veličinu određenu pri stvaranju, zadano 10 GB. Promijenite je ručno s `rdc repo resize` ili postavite [pravilo automatske veličine](/hr/docs/repositories-storage#automatic-size-policy) kako bi ga stroj povećavao tijekom rada do izričito zadane gornje granice. Automatski rastu samo repozitoriji, nikada pool. Repozitorij zauzima samo ono što je zapisano, a [`repo trim`](/hr/docs/repositories-storage#reclaim-space-with-trim) vraća oslobođeni prostor u pool. Zbroj kvota može biti veći od poola, stoga pratite [izvješće o ispravnosti pohrane](/hr/docs/monitoring#storage-health).

## CLI

| Ograničenje | Vrijednost |
|---|---|
| Istodobne `rdc` naredbe po stroju | Neograničeno; svaka otvara vlastitu SSH vezu |
| Istodobna pokretanja repozitorija (`repo up --all`) | Zadano 3, postavlja se s `--concurrency` |
| Trajanje `rdc` sesije | Bez vremenskog ograničenja |

## Povezano

- [Portovi, rute i certifikati](/hr/docs/limits-networking)
- [Ograničenja i kvota sigurnosnih kopija](/hr/docs/limits-backups)
- [Podržani sustavi i ograničenja kontrolnih točaka](/hr/docs/limits-platform)
- [Zahtjevi](/hr/docs/requirements)
