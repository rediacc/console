---
title: Partnerite haldus
description: Kuidas juuradministraatorid haldavad partnereid, taotlusi, tehinguid, pakkumisi, sertifikaate, eksameid ja prooviversiooni litsentse.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: et
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partnerite haldus

Need ainult juurkasutajale mõeldud lehed jaotises **/account/admin** juhivad partnerprogrammi. Partneri poolt kirjeldab leht [Partneriportaal](/et/docs/partner-portal).

## Partnerid ja taotlused

| Leht | Tee | Kasutus |
|---|---|---|
| Partnerid | `/account/admin/partners` | Aktiivsete partnerite nimekiri koos ettevõtte, taseme ja liitumiskuupäevaga. Filtreeri taseme ja oleku järgi |
| Partneri üksikasjad | `/account/admin/partners/:id` | **Muuda taset**, peata ja aktiveeri uuesti, kiida heaks avalik kataloogikirje, kirjuta üle prooviversiooni piirid, vastavuse kontrollnimekiri, liikmed, sertifikaadid ja tehingud |
| Taotlused | `/account/admin/partner-applications` | Liitumistaotluste järjekord. **Vaata üle** näitab üksikasju. **Kiida heaks** loob partnerorganisatsiooni ja saadab e-postiga sisselogimislingi. **Lükka tagasi** nõuab põhjust, mille taotleja näeb |

Kehtiv tase langeb tagasi tasemele Registreeritud, kui Hõbedal või kõrgemal puudub kaks kehtivat sertifikaati.

## Tehingud ja pakkumised

| Leht | Tee | Kasutus |
|---|---|---|
| Tehingud | `/account/admin/partner-deals` | Registreeritud tehingute järjekord. Domeen, mille on registreerinud rohkem kui üks partner, märgitakse konfliktiks. **Kiida heaks** käivitab 90-päevase kaitseakna. **Lükka tagasi** nõuab põhjust. Väljastatud pakkumine näitab oma loa olekut ja vajaduse korral nuppu **Anna käsitsi** |
| Pakkumised | `/account/admin/partner-quotes` | Väljastatud pakkumised partnerite lõikes koos kliendi, lepingu kogumaksumuse, marginaali ja kehtivusega. Filtreeri partneri ja selle järgi, kas litsents anti |
| Pakkumise üksikasjad | `/account/admin/partner-quotes/:id` | Ettepaneku kokkuvõte, partneri majandus, seotud tehing ja klient |

Pakkumise üksikasjade lehel **Registreeri makse ja anna litsents** uuendab kliendi tellimuse pakutud väljaandele, kui makse on saabunud. Andmist ei saa tagasi võtta ja aktiivne prooviversiooni litsents asendatakse.

## Sertifitseerimine

| Leht | Tee | Kasutus |
|---|---|---|
| Küsimuste pank | `/account/admin/question-bank` | Loo ja muuda eksamiküsimusi suuna, teema ja raskuse järgi, koos valikute, õige vastuse ja selgitusega. **Deaktiveeri** eemaldab küsimuse uutest eksamitest ja jätab varasemad katsed lahendatavaks |
| Sertifikaadid | `/account/admin/certificates` | Sertifikaadid partnerite lõikes, filtreeritavad partneri järgi. **Tühista** võtab sertifikaadi kohe ära |
| Kataloogiversioonid | `/account/admin/catalog-versions` | Avaldatud pakkumisekoostaja kataloogid. **Vaata** näitab versiooni. Uue avaldamiseks kleebi selle JSON, mida enne salvestamist valideeritakse |

## Prooviversioonide järelevalve

Leht aadressil **/account/admin/evals** loetleb partnerite välja antud prooviversiooni litsentse koos partneri, kliendi, plaani, väljaandmise ja aegumise kuupäevaga. Filtreeri oleku järgi ja nende litsentside järgi, mis aeguvad seitsme päeva jooksul. **Tühista** lõpetab prooviversiooni, peatab kliendi prooviversiooni tellimuse ja vabastab ühe partneri prooviversiooni slotti.

## Seotud

- [Admin portaal](/et/docs/admin-portal)
- [Partneriportaal](/et/docs/partner-portal)
