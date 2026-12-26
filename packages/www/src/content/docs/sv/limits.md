---
title: Gränser och kvoter
description: >-
  Referens för de gränser, maxvärden och kvoter som gäller för Rediaccs repositoryn,
  tjänster, nätverk och lagring.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: sv
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Gränser och kvoter

Här samlas de gränser som formar en driftsättning. Tre är hårda och ändras inte med hårdvaran: 61 tjänster per repository, minst Linux-kärna 6.1 och Let's Encrypts tak för certifikat per domän. Allt annat är mjukt och växer med maskinen. Siffror som beror på planen (repositorystorlek, användare, repositoryn, lagring för säkerhetskopior hos Rediacc) finns på [prissidan](/sv/pricing).

## Tjänster per repository

Ett repository kör upp till **61 tjänster** samtidigt. Varje tjänst får en egen privat IP-adress, och adressblocket för ett repository har 61 platser. Om du når taket tyder det oftast på ett arkitekturproblem: flytta sidecars och övervakningsagenter till ett separat repository eller minska antalet fristående processer.

## Repositoryn och forkar

Det finns inget hårt tak för antalet repositoryn per maskin. Disk, RAM och CPU avgör:

| Resurs | Effekt |
|---|---|
| Disk | Varje repository är krypterat och lagras i datalagrets pool, och alla repositoryn måste få plats i den |
| RAM | Varje repository som körs startar en egen Docker-daemon och egna containrar |
| CPU | Parallella starter, säkerhetskopieringar och forkningar ger tillfällig belastning |

Maskiner med 32 GB RAM och 500 GB lagring kör ofta 100 repositoryn eller fler. Forkar har inte heller någon gräns. En fork delar oförändrade data med sin källa, har egna adresser och en egen Docker-daemon och tar bara diskutrymme för data som skrivs efter att den skapats.

## Datalagret och repositorystorlek

Datalagret är en pool med fast storlek som skapas när maskinen konfigureras. Det växer aldrig av sig själv.

- Rekommenderat minimum är 50 GB, och maximum är hela disken.
- [Utöka poolen](/sv/docs/setup-datastore#grow-a-datastore) för hand. Poolen från maskininstallationen växer medan den används, en extra lokal offline.
- Poolen kräver **Linux-kärna 6.1 eller senare**.

Varje repository har en maxstorlek som sätts när det skapas, 10 GB som standard. Ändra den för hand med `rdc repo resize`, eller ange en [policy för automatisk storlek](/sv/docs/repositories-storage#automatic-size-policy) så att maskinen utökar det under drift upp till ett uttryckligt tak. Bara repositoryn växer automatiskt, aldrig poolen. Ett repository tar bara upp det som har skrivits, och [`repo trim`](/sv/docs/repositories-storage#reclaim-space-with-trim) lämnar tillbaka frigjort utrymme till poolen. Kvoterna kan tillsammans bli större än poolen, så håll ett öga på [lagringens hälsorapport](/sv/docs/monitoring#storage-health).

## CLI

| Gräns | Värde |
|---|---|
| Samtidiga `rdc`-kommandon per maskin | Obegränsat, varje kommando öppnar en egen SSH-anslutning |
| Parallella repositorystarter (`repo up --all`) | 3 som standard, ställs in med `--concurrency` |
| Längd på en `rdc`-session | Ingen tidsgräns |

## Relaterat

- [Portar, rutter och certifikat](/sv/docs/limits-networking)
- [Gränser och kvot för säkerhetskopior](/sv/docs/limits-backups)
- [System som stöds och gränser för kontrollpunkter](/sv/docs/limits-platform)
- [Systemkrav](/sv/docs/requirements)
