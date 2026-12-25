---
title: Podporované systémy a omezení checkpointů
description: Podporované operační systémy, požadavky na jádro a omezení při vytváření a obnovování checkpointů.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: cs
sourceHash: "1915c8ae616f4a08"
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

Živá migrace s CRIU má tato omezení:

- **Jen po zapnutí.** Checkpoint se vytváří jen u kontejnerů se štítkem `rediacc.checkpoint=true`. Databáze a bezstavové služby se při obnovení spustí načisto.
- **Jádro.** Linux 6.1 nebo novější na obou strojích.
- **Hostitelská síť.** U kontejnerů s vlastní konfigurací sítě nelze vytvořit checkpoint.
- **Paměť.** Checkpoint je tak velký jako rezidentní paměť procesu. Proces, který drží v mezipaměti 4 GB, vytvoří checkpoint o velikosti 4 GB.
- **Spojení TCP.** Aktivní spojení se nezachovají. Obnovený proces vidí uzavřené sockety a musí se znovu připojit.
- **Fork za běhu na stejném stroji.** `rdc repo fork <name> --tag <tag> --checkpoint` a následné `rdc repo up` funguje i za běhu původního repozitáře. Obnovené procesy se přesměrují z adres původního repozitáře na vlastní adresy forku a první opětovné použití obnoveného spojení TCP přesto selže.

## Související

- [Požadavky](/cs/docs/requirements)
- [Limity a kvóty](/cs/docs/limits)
