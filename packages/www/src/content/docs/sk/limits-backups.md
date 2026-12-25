---
title: Limity a kvóta záloh
description: Limity súbežnosti, uchovávania a kvóty úložiska pre zálohy Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: sk
sourceHash: "d244d01bbed443e3"
---

# Limity a kvóta záloh

Zálohy obmedzujú pravidlá súbežnosti, pravidlá uchovávania a kvóta úložiska pre každé predplatné.

## Limity

| Limit | Hodnota |
|---|---|
| Snímky na repozitár | Bez limitu nad rámec kvóty úložiska. Každá snímka sa obnovuje nezávisle |
| Súbežné snímky jedného repozitára | 1. Druhé spustenie sa preskočí, nezaradí sa do frontu. Spustite ho potom znova |
| Súbežné studené snímky | 1 na dátové úložisko. Druhý príkaz `rdc backup snapshot --cold` sa okamžite odmietne a nič nezastaví |
| Frekvencia záloh | Bez minimálneho intervalu. Rýchlosť nahrávania obmedzíte príkazom `rdc backup strategy set <name> --bwlimit "6M"` |
| Zálohovanie medzi strojmi | Podporované. Cieľ potrebuje dosť miesta v dátovom úložisku |

## Uchovávanie

Uchovávanie nastavíte príkazom `rdc backup retention set` a prepínačmi `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` alebo `--keep-within`. Uchovávanie vynucuje server. Pravidlá si vopred zobrazíte príkazom `rdc backup retention preview`. `rdc backup retention clear` pravidlá odstráni a znova platia predvolené pravidlá balíka alebo servera. Každý balík má pre tieto hodnoty vlastný strop.

## Kvóta úložiska

Snímky sa ukladajú do hosťovaného úložiska blokov, ktoré sa meria pre každé predplatné vo **fyzicky uložených jedinečných bajtoch**: teda v tom, čo zostáva po deduplikácii. Snímky, ktoré zdieľajú údaje, a repozitáre z jednej rodiny forkov počítajú tieto údaje iba raz. Kvóta pre každý balík je v [cenníku](/sk/pricing). Predplatné môže mať vlastnú výnimku, preto si skontrolujte skutočnú hodnotu:

```bash
rdc backup usage
```

Registrované (bezplatné) účty nemajú hosťované úložisko a zálohujú do vlastného úložiska S3.

Kvóta sa kontroluje pred presunom údajov. Snímka, ktorá by ju prekročila, sa odmietne, keď stroj požiada o nahratie. Presné dosiahnutie kvóty je povolené a o jeden bajt viac sa odmietne. Prebiehajúce nahrávania sa počítajú ako využité. Prekročenie kvóty nikdy nič neodstráni: nové nahrávania sa zastavia a existujúce snímky zostanú.

## Keď predplatné skončí

Úložisko záloh je potom iba na čítanie. Existujúce snímky zostávajú čitateľné a nové sa nenahrávajú. Keď sa platený balík skončí a účet prejde na balík Free, údaje sa uchovávajú najmenej **30 dní** a potom sa odstránia. Keď predplatné vyprší bez tohto prechodu, údaje sa uchovávajú **60 dní**. Samotné pozastavenie nič neodstraňuje. Vrátenie platby za predplatné odstránenie pozastaví.

Kópie medzi strojmi vytvorené príkazom `rdc repo push` túto kvótu nevyužívajú. Ukladajú sa do cieľového dátového úložiska a obmedzuje ich jeho voľné miesto.

## Súvisiace

- [Ciele zálohovania](/sk/docs/backup-destinations)
- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Limity a kvóty](/sk/docs/limits)
