---
title: Podporované systémy a obmedzenia kontrolných bodov
description: Podporované operačné systémy, požiadavky na jadro a obmedzenia vytvárania a obnovenia kontrolných bodov.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: sk
sourceHash: "1915c8ae616f4a08"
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

Migrácia za behu pomocou CRIU má tieto obmedzenia:

- **Iba na výslovné zapnutie.** Kontrolný bod sa vytvára iba pre kontajnery so štítkom `rediacc.checkpoint=true`. Databázy a bezstavové služby sa pri obnovení spustia nanovo.
- **Jadro.** Linux 6.1 alebo novší na oboch strojoch.
- **Sieť hostiteľa.** Pre kontajnery s vlastnou konfiguráciou siete sa kontrolný bod vytvoriť nedá.
- **Pamäť.** Kontrolný bod je taký veľký ako rezidentná pamäť procesu. Proces, ktorý má v cache 4 GB, vytvorí kontrolný bod s veľkosťou 4 GB.
- **Spojenia TCP.** Aktívne spojenia sa nezachovajú. Obnovený proces uvidí zatvorené sockety a musí sa pripojiť znova.
- **Fork za behu na tom istom stroji.** `rdc repo fork <name> --tag <tag> --checkpoint` a následne `rdc repo up` funguje, kým rodič beží. Obnovené procesy sa presmerujú z adries rodiča na vlastné adresy forku ale prvé opätovné použitie obnoveného spojenia TCP aj tak zlyhá.

## Súvisiace

- [Požiadavky](/sk/docs/requirements)
- [Limity a kvóty](/sk/docs/limits)
