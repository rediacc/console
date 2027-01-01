---
title: Mobilā lietotne
description: Brīdinājumi pārlūkā un veikala lietotnē, servera iestatījums, atbloķēšana tālrunī un Rediacc lietotnes neparakstītās testa versijas.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: lv
sourceHash: "3f0caea4971b12db"
---

# Mobilā lietotne

Rediacc lietotne ir neliels tālruņa lietotnes apvalks ap tīmekļa portālu. Tā atver tā servera portālu, kurā ir konts, tāpēc katrs ekrāns atbilst šim serverim.

## Brīdinājumi

Brīdinājumos ir tikai identifikatori, nekad repozitoriju dati, un tie atver norādīto apstiprinājumu, lietu vai automatizēto tērzēšanu.

- **Pārlūka brīdinājumi** darbojas katrā instalācijā. Portālu var instalēt kā lietotni no pārlūka, un pārlūks rāda sistēmas paziņojumu pat tad, ja cilne ir aizvērta. Ieslēdziet tos iestatījumu kartītē.
- **Veikala lietotnes brīdinājumi** ir tālruņa sistēmas paziņojumi, ko sūta Rediacc mākonis. Uzņēmuma uzturētas instalācijas tos pārsūta tikai pēc tam, kad administrators ir ieslēdzis pārsūtīšanu. Pārsūtīšanā ir instalācijas identifikators un identifikators, kas pats neko neatklāj, bet nekad nav satura.

## Servera izvēle

Pirmajā ekrānā jānorāda, kurā Rediacc serverī ir konts. Rediacc mākonis piedāvā eu, us un asia. Uzņēmums, kas pats uztur Rediacc, ievada savu adresi, piemēram, `https://portal.example.com`. Pirms saglabāšanas adresi pārbauda pēc servera publiskās informācijas un API versijas. Var saglabāt vairākus serverus, un lietotne atver izvēlēto.

## Atbloķēšana tālrunī

Konfigurācijas atbloķēšanai izmanto piekļuves atslēgu tālrunī. Atslēgu atbloķē tālrunī, un serveris to nekad neredz. Ar pielāgotu serveri iOS pierakstīšanās notiek sistēmas tīmekļa autentifikācijas logā, paša servera lapās.

## Neparakstītās versijas

Testa versijas nav parakstītas, kamēr nav veikalu kontu: Android atkļūdošanas APK, Android komplekts (bundle) un iOS simulatora versija. [Lejupielāžu lapa](/lv/downloads) tās uzskaita ar SHA-256 kontrolsummām, un pirms instalēšanas versija jāpārbauda pēc tās kontrolsummas. Android versijas darbojas emulatorā ar testa piekļuves datu sniedzēju, tāpēc atbloķēšanas plūsmu pārbauda bez fiziska tālruņa.
