---
title: Limity a kvóty
description: >-
  Přehled limitů, maxim a kvót, které platí pro repozitáře, služby, sítě
  a úložiště Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: cs
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limity a kvóty

Tato stránka shrnuje limity, které ovlivňují podobu nasazení. Tři jsou pevné a s hardwarem se nemění: 61 služeb na repozitář, minimální jádro Linux 6.1 a omezení počtu certifikátů na doménu od Let's Encrypt. Všechno ostatní je pružné a roste se strojem. Čísla závislá na tarifu (velikost repozitáře, uživatelé, repozitáře, hostované úložiště záloh) najdete v [ceníku](/cs/pricing).

## Služby na repozitář

Repozitář provozuje současně až **61 služeb**. Každá služba dostane vlastní privátní IP adresu a blok adres repozitáře má 61 míst. Dosažení limitu obvykle ukazuje na problém v architektuře: přesuňte pomocné kontejnery a monitorovací agenty do samostatného repozitáře nebo snižte počet nezávislých procesů.

## Repozitáře a forky

Pevný limit repozitářů na stroj neexistuje. Rozhodují disk, RAM a CPU:

| Zdroj | Vliv |
|---|---|
| Disk | Každý repozitář je zašifrovaný a uložený v poolu datového úložiště a všechny se do něj musí vejít |
| RAM | Každý běžící repozitář spouští vlastního démona Dockeru a kontejnery |
| CPU | Souběžné spouštění, zálohování a vytváření forků přidávají dočasnou zátěž |

Stroje s 32 GB RAM a 500 GB úložiště běžně provozují 100 i více repozitářů. Ani forky nemají limit. Fork sdílí nezměněná data se svým zdrojem, má vlastní adresy a vlastního démona Dockeru a místo na disku zabírá jen pro data zapsaná po vytvoření.

## Datové úložiště a velikost repozitáře

Datové úložiště je pool pevné velikosti vytvořený při nastavení stroje. Samo nikdy neroste.

- Doporučené minimum je 50 GB, maximem je disk.
- [Zvětšujte pool](/cs/docs/setup-datastore#grow-a-datastore) ručně. Ten z nastavení stroje roste za provozu, další místní offline.
- Pool vyžaduje **jádro Linux 6.1 nebo novější**.

Každý repozitář má maximální velikost nastavenou při vytvoření, ve výchozím stavu 10 GB. Změníte ji ručně pomocí `rdc repo resize`, nebo nastavte [pravidlo automatické velikosti](/cs/docs/repositories-storage#automatic-size-policy), aby ho stroj zvětšoval za běhu až po výslovně daný strop. Automaticky rostou jen repozitáře, nikdy pool. Repozitář zabírá jen to, co bylo zapsáno, a [`repo trim`](/cs/docs/repositories-storage#reclaim-space-with-trim) vrací uvolněné místo do poolu. Součet kvót může být větší než pool, proto sledujte [zprávu o stavu úložiště](/cs/docs/monitoring#storage-health).

## CLI

| Limit | Hodnota |
|---|---|
| Souběžné příkazy `rdc` na stroj | Neomezeně, každý otevírá vlastní spojení SSH |
| Souběžná spuštění repozitářů (`repo up --all`) | Ve výchozím stavu 3, nastavuje se pomocí `--concurrency` |
| Délka relace `rdc` | Bez časového limitu |

## Související

- [Porty, trasy a certifikáty](/cs/docs/limits-networking)
- [Limity a kvóty záloh](/cs/docs/limits-backups)
- [Podporované systémy a omezení checkpointů](/cs/docs/limits-platform)
- [Požadavky](/cs/docs/requirements)
