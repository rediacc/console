---
title: Limity a kvóty
description: >-
  Prehľad limitov, maximálnych hodnôt a kvót, ktoré platia pre repozitáre,
  služby, sieť a úložisko v Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: sk
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limity a kvóty

Na tejto stránke sú zhrnuté limity, ktoré ovplyvňujú podobu nasadenia. Tri sú pevné a hardvér ich neposunie: 61 služieb na repozitár, jadro Linux aspoň 6.1 a obmedzenie počtu certifikátov Let's Encrypt na doménu. Všetko ostatné je pružné a rastie so strojom. Čísla závislé od balíka (veľkosť repozitára, používatelia, repozitáre, hosťované úložisko záloh) sú na stránke [s cenníkom](/sk/pricing).

## Služby na repozitár

V jednom repozitári beží súčasne najviac **61 služieb**. Každá služba dostane vlastnú súkromnú IP adresu a blok adries repozitára má 61 miest. Dosiahnutie limitu zvyčajne naznačuje problém v architektúre: presuňte sidecar kontajnery a monitorovacích agentov do samostatného repozitára alebo znížte počet nezávislých procesov.

## Repozitáre a forky

Počet repozitárov na stroj nemá pevný strop. Rozhoduje disk, RAM a CPU:

| Zdroj | Vplyv |
|---|---|
| Disk | Každý repozitár je zašifrovaný a uložený v pooli dátového úložiska a všetky repozitáre sa doň musia zmestiť |
| RAM | Každý bežiaci repozitár spúšťa vlastného démona Docker a kontajnery |
| CPU | Súbežné spúšťanie, zálohovanie a forkovanie prinášajú dočasnú záťaž |

Na strojoch s 32 GB RAM a 500 GB úložiska bežne beží 100 aj viac repozitárov. Ani forky nemajú limit. Fork zdieľa nezmenené údaje so zdrojom, má vlastné adresy a vlastného démona Docker a zaberá na disku miesto iba pre údaje zapísané po vytvorení.

## Dátové úložisko a veľkosť repozitára

Dátové úložisko je pool s pevnou veľkosťou, ktorý sa vytvorí pri nastavení stroja. Sám od seba nikdy nerastie.

- Odporúčané minimum je 50 GB a maximum je veľkosť disku.
- [Zväčšujte pool](/sk/docs/setup-datastore#grow-a-datastore) ručne. Ten z nastavenia stroja rastie za behu, ďalší lokálny offline.
- Pool vyžaduje **jadro Linux 6.1 alebo novšie**.

Každý repozitár má maximálnu veľkosť nastavenú pri vytvorení, predvolene 10 GB. Zmeníte ju ručne príkazom `rdc repo resize`, alebo nastavte [pravidlo automatickej veľkosti](/sk/docs/repositories-storage#automatic-size-policy), aby ju stroj zväčšoval za behu až po výslovne určený strop. Automaticky rastú len repozitáre, pool nikdy. Repozitár zaberá iba to, čo sa doň zapísalo, a [`repo trim`](/sk/docs/repositories-storage#reclaim-space-with-trim) vráti uvoľnené miesto do poolu. Súčet kvót môže presiahnuť veľkosť poolu, preto sledujte [správu o stave úložiska](/sk/docs/monitoring#storage-health).

## CLI

| Limit | Hodnota |
|---|---|
| Súbežné príkazy `rdc` na stroj | Bez obmedzenia; každý si otvorí vlastné pripojenie SSH |
| Súbežné spúšťanie repozitárov (`repo up --all`) | Predvolene 3, nastavuje sa cez `--concurrency` |
| Dĺžka relácie `rdc` | Bez časového limitu |

## Súvisiace

- [Porty, trasy a certifikáty](/sk/docs/limits-networking)
- [Limity a kvóta záloh](/sk/docs/limits-backups)
- [Podporované systémy a obmedzenia kontrolných bodov](/sk/docs/limits-platform)
- [Požiadavky](/sk/docs/requirements)
