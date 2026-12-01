---
title: Mobiilirakendus
description: Hoiatused brauseris ja poerakenduses, serveri seadistus, telefoniga avamine ja Rediacci rakenduse allkirjastamata testiversioonid.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: et
sourceHash: "8ec4ce92333883e2"
sourceCommit: "910deb4e3d0001d4d3a4c6641ed0cf525923f0ef"
---

# Mobiilirakendus

Rediacci rakendus on õhuke natiivne ümbris veebiportaali ümber. See avab selle serveri portaali, kus konto asub, nii et iga vaade vastab sellele serverile.

## Hoiatused

Hoiatused kannavad ainult tunnuseid, mitte kunagi hoidla andmeid, ning avavad kinnituse, juhtumi või automaatse vestluse, mida nad nimetavad.

- **Brauserihoiatused** töötavad igas paigalduses. Portaali saab brauserist rakendusena paigaldada ning brauser näitab süsteemiteavitust ka siis, kui vaheleht on suletud. Need lülitatakse sisse seadete kaardilt.
- **Poerakenduse hoiatused** on natiivsed teavitused, mis saadetakse Rediacci pilvest. Ettevõtte hallatavad paigaldused edastavad neid alles pärast seda, kui administraator on edastuse sisse lülitanud. Edastus kannab paigalduse tunnust ja läbipaistmatut tunnust, mitte kunagi sisu.

## Serveri valimine

Esimene vaade küsib, millisel Rediacci serveril konto asub. Rediacci pilv pakub piirkondi eu, us ja asia. Ettevõte, mis käitab Rediacci ise, sisestab oma aadressi, näiteks `https://portal.example.com`. Aadressi kontrollitakse enne salvestamist serveri avaliku teabe ja API versiooni vastu. Salvestada saab mitu serverit ning rakendus avab valitud serveri.

## Avamine telefoniga

Konfiguratsiooni avamiseks kasutatakse telefoni passkey'd. Rakendus kutsub platvormi passkey'de teenust PRF-laiendiga, mistõttu võti tuletatakse seadmes ja server ei näe seda kunagi. Oma serveri korral logib iOS sisse süsteemi veebiautentimise lehe kaudu serveri enda lehtedel.

## Allkirjastamata versioonid

Testversioonid on allkirjastamata, kuni poekontod on olemas: Androidi silumis-APK, Androidi komplekt ja iOS-i simulaatori versioon. [Allalaadimiste leht](/et/downloads) loetleb need koos nende SHA-256 kontrollsummadega ning enne paigaldamist tuleks versiooni kontrollsummaga kontrollida. Androidi versioonid töötavad emulaatoris testmandaadipakkujaga, nii et avamisvoogu testitakse ilma päris telefonita.
