---
title: System som stöds och gränser för kontrollpunkter
description: "Operativsystem som stöds och krav på kärnan."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: sv
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# System som stöds och gränser för kontrollpunkter

Fjärrmaskiner måste köra ett av de CI-testade systemen nedan och en kärna i version **6.1 eller senare**. Installationen avvisar äldre kärnor med ett tydligt fel. Listan stämmer med [Systemkrav](/sv/docs/requirements).

## Operativsystem som stöds

| OS | Lägsta version | Standardkärna |
|---|---|---|
| Ubuntu | 24.04 LTS (rekommenderas) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kärna 6.1 ger förbättringar för lagring som är viktiga för stora datalager, och den krävs för nätverksisoleringen som skiljer repositoryn åt. Rocky Linux 10 och RHEL 10 stöds inte, eftersom deras standardkärna levereras utan en lagringsmodul som Rediacc behöver. Oracle Linux 10 fungerar eftersom dess Unbreakable Enterprise Kernel innehåller den.

Alla fem systemen har de kärnfunktioner som Rediacc behöver, bland annat cgroups v2. Landlock krävs: Rediacc nekar skal och överföringar med repositorynycklar när sandlådekontrollen inte rapporterar att det finns. Fyra system har Landlock aktiverat som standard. På Oracle Linux 10 måste det läggas till i startlistan `lsm=`. Se [Systemkrav](/sv/docs/requirements).

## Gränser för kontrollpunkter och återställning

`--checkpoint` accepteras inte i den här versionen. Appen startar från sin disk. Vad det innebär för en app står i [Regler för livemigrering](/sv/docs/rules-of-rediacc-criu).

## Relaterat

- [Systemkrav](/sv/docs/requirements)
- [Gränser och kvoter](/sv/docs/limits)
