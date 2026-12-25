---
title: Mobilna aplikacija
description: Upozorenja u pregledniku i aplikaciji iz trgovine, postavka poslužitelja, otključavanje telefonom i nepotpisane probne verzije aplikacije Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: hr
sourceHash: "3f0caea4971b12db"
---

# Mobilna aplikacija

Aplikacija Rediacc tanka je nativna ljuska oko web-portala. Otvara portal poslužitelja na kojem je korisnički račun, pa svaki zaslon odgovara tom poslužitelju.

## Upozorenja

Upozorenja sadrže samo identifikatore, nikad podatke repozitorija, i otvaraju odobrenje, slučaj ili automatizirani razgovor koji navode.

- **Upozorenja preglednika** rade na svakoj instalaciji. Portal se iz preglednika može instalirati kao aplikacija, a preglednik prikazuje sistemsku obavijest i kad je kartica zatvorena. Uključite ih na kartici s postavkama.
- **Upozorenja aplikacije iz trgovine** nativne su obavijesti koje se šalju iz Rediacc clouda. Instalacije koje vodi tvrtka prosljeđuju ih tek nakon što administrator uključi prosljeđivanje. Pritom se šalju samo identifikator instalacije i identifikator iz kojeg se ništa ne može iščitati, nikad sadržaj.

## Odabir poslužitelja

Prvi zaslon pita na kojem se poslužitelju Rediacc nalazi korisnički račun. Rediacc cloud nudi eu, us i asia. Tvrtka koja sama pokreće Rediacc upisuje vlastitu adresu, primjerice `https://portal.example.com`. Adresa se prije spremanja provjerava prema javnim podacima poslužitelja i verziji njegova API-ja. Može se spremiti više poslužitelja, a aplikacija otvara odabrani.

## Otključavanje telefonom

Za otključavanje konfiguracije služi pristupni ključ na telefonu. Ključ se otključava na telefonu i poslužitelj ga nikad ne vidi. Kod vlastitog poslužitelja prijava na sustavu iOS odvija se u sistemskom prozoru za web-autentifikaciju, na stranicama samog poslužitelja.

## Nepotpisane verzije

Probne su verzije nepotpisane dok ne postoje računi u trgovinama aplikacija: Android debug APK, Android bundle i verzija za iOS simulator. [Stranica za preuzimanje](/hr/downloads) navodi ih s njihovim kontrolnim zbrojevima SHA-256, a verziju treba prije instalacije provjeriti prema njezinu kontrolnom zbroju. Android verzije rade na emulatoru s probnim pružateljem vjerodajnica, pa se tijek otključavanja testira bez fizičkog telefona.
