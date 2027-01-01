---
title: Podporované systémy a obmedzenia kontrolných bodov
description: "Podporované operačné systémy a požiadavky na jadro."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: sk
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Podporované systémy a obmedzenia kontrolných bodov

Na vzdialených strojoch musí bežať jeden z nižšie uvedených systémov testovaných v CI a jadro **verzie 6.1 alebo novšej**. Nastavenie staršie jadrá odmietne s jasnou chybou. Zoznam zodpovedá stránke [Požiadavky](/sk/docs/requirements).

## Podporované operačné systémy

| Operačný systém | Minimálna verzia | Predvolené jadro |
|---|---|---|
| Ubuntu | 24.04 LTS (odporúčané) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Jadro 6.1 prináša vylepšenia úložiska, ktoré sú dôležité pre veľké dátové úložiská, a vyžaduje sa pre sieťovú izoláciu, ktorá oddeľuje repozitáre. Rocky Linux 10 a RHEL 10 nie sú podporované, pretože ich štandardné jadro sa dodáva bez modulu úložiska, ktorý Rediacc potrebuje. Oracle Linux 10 funguje, pretože jeho Unbreakable Enterprise Kernel tento modul obsahuje.

Všetkých päť systémov poskytuje funkcie jadra, ktoré Rediacc potrebuje, vrátane cgroups v2. Landlock je povinný: Rediacc odmietne shelly s kľúčmi repozitára a prenosy, ak ho kontrola sandboxu neoznámi ako dostupný. Štyri systémy majú Landlock predvolene zapnutý. Na Oracle Linux 10 ho treba pridať do zoznamu `lsm=` pri štarte systému. Pozrite si stránku [Požiadavky](/sk/docs/requirements).

## Obmedzenia vytvárania a obnovenia kontrolných bodov

`--checkpoint` sa v tejto verzii neprijíma. Aplikácia sa spustí zo svojho disku. Čo to znamená pre aplikáciu, opisuje stránka [Pravidlá migrácie za behu](/sk/docs/rules-of-rediacc-criu).

## Súvisiace

- [Požiadavky](/sk/docs/requirements)
- [Limity a kvóty](/sk/docs/limits)
