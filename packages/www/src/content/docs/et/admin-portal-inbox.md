---
title: Kontakti, tagasiside ja uudiskirja haldus
description: Kuidas juuradministraatorid vaatavad üle kontaktisõnumid, CLI tagasisideraportid, uudiskirja tellijad ja pealtmeelitusmaterjalide allalaadimised.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: et
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Kontakti, tagasiside ja uudiskirja haldus

Need ainult juurkasutajale mõeldud lehed jaotises **/account/admin** koondavad kõik, mida külastajad ja kasutajad saadavad.

## Kontakt

| Leht | Tee | Kasutus |
|---|---|---|
| Ülevaade | `/account/admin/contact` | Kontaktivormi saatmiste arv: kokku, viimase seitsme päeva jooksul ja teema järgi |
| Saadetised | `/account/admin/contact/submissions` | Iga sõnum koos nime, teema, allika ja keelega. Filtreeri oleku (uus, loetud, vastatud, arhiveeritud) ja teema järgi. Sea olek või kustuta sõnum |

## Tagasiside

Tagasiside tuleb käsust `rdc feedback`.

| Leht | Tee | Kasutus |
|---|---|---|
| Ülevaade | `/account/admin/feedback` | Eristatavad sõrmejäljed ja esinemiskordade koguarv koos lingiga raportitele |
| Raportid | `/account/admin/feedback/reports` | Sõrmejälje järgi rühmitatud raportid koos käsu, vea, esinemiskordade, teataja, organisatsioonide, versioonide ning esmase ja viimase esinemisega. Siin saab rühma olekut muuta. Parandatud rühm jätab meelde versiooni, mis selle parandas |

## Uudiskiri

| Leht | Tee | Kasutus |
|---|---|---|
| Kasv | `/account/admin/newsletter` | Tellijad allika järgi, konversioonimäär ja pealtmeelitusmaterjalide allalaadimised |
| Tellijad | `/account/admin/newsletter/subscribers` | Tellijad koos allika, keele ja olekuga (ootel, kinnitatud või loobunud). Filtreeri oleku või allika järgi ja kustuta tellija |
| Pealtmeelitusmaterjalid | `/account/admin/newsletter/lead-magnets` | Veebisaidi piiratud ressursside allalaadimised koos materjali ja kuupäevaga |

## Seotud

- [Haldusportaal](/et/docs/admin-portal)
- [Partnerite haldus](/et/docs/admin-portal-partners)
