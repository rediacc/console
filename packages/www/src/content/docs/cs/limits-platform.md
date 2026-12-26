---
title: Podporované systémy a omezení checkpointů
description: "Podporované operační systémy a požadavky na jádro."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: cs
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Podporované systémy a omezení checkpointů

Na vzdálených strojích musí běžet některý z níže uvedených systémů testovaných v CI a jádro **6.1 nebo novější**. Nastavení stroje starší jádra odmítne se srozumitelnou chybou. Seznam odpovídá stránce [Požadavky](/cs/docs/requirements).

## Podporované operační systémy

| Operační systém | Minimální verze | Výchozí jádro |
|---|---|---|
| Ubuntu | 24.04 LTS (doporučeno) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Jádro 6.1 přináší vylepšení úložiště, která jsou důležitá u velkých datových úložišť, a vyžaduje ho síťová izolace, která od sebe odděluje repozitáře. Rocky Linux 10 a RHEL 10 podporované nejsou, protože jejich standardní jádro se dodává bez modulu pro úložiště, který Rediacc potřebuje. Oracle Linux 10 funguje, protože jeho Unbreakable Enterprise Kernel tento modul obsahuje.

Všech pět systémů poskytuje funkce jádra, které Rediacc potřebuje, včetně cgroups v2. Landlock je povinný: Rediacc odmítne shelly s klíčem repozitáře a přenosy, když ho kontrola sandboxu nehlásí jako dostupný. Čtyři systémy mají Landlock ve výchozím stavu zapnutý. V Oracle Linux 10 ho musíte přidat do spouštěcího seznamu `lsm=`. Viz [Požadavky](/cs/docs/requirements).

## Omezení checkpointů a obnovení

`--checkpoint` se v této verzi nepřijímá. Aplikace se spustí ze svého disku. Co to pro aplikaci znamená, popisují [Pravidla živé migrace](/cs/docs/rules-of-rediacc-criu).

## Související

- [Požadavky](/cs/docs/requirements)
- [Limity a kvóty](/cs/docs/limits)
