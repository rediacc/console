---
title: Limity a kvóty záloh
description: Limity souběžnosti, uchovávání a kvóty úložiště pro zálohy Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: cs
sourceHash: "d244d01bbed443e3"
---

# Limity a kvóty záloh

Zálohy omezují pravidla souběžnosti, pravidla uchovávání a kvóta úložiště pro každé předplatné.

## Limity

| Limit | Hodnota |
|---|---|
| Snímky na repozitář | Bez omezení kromě kvóty úložiště. Každý snímek lze obnovit samostatně |
| Souběžné snímky jednoho repozitáře | 1. Druhé spuštění se přeskočí, do fronty se nezařadí. Spusťte ho později znovu |
| Souběžné studené snímky | 1 na datové úložiště. Druhý `rdc backup snapshot --cold` je okamžitě odmítnut a nic nezastaví |
| Četnost záloh | Žádný minimální interval. Rychlost odesílání omezíte pomocí `rdc backup strategy set <name> --bwlimit "6M"` |
| Záloha mezi stroji | Podporována. Cíl potřebuje dost místa v datovém úložišti |

## Uchovávání

Uchovávání nastavíte příkazem `rdc backup retention set` s přepínači `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` nebo `--keep-within`. Uchovávání vynucuje server. Účinek pravidel si předem zobrazíte pomocí `rdc backup retention preview`. `rdc backup retention clear` pravidla odstraní a znovu platí výchozí nastavení tarifu nebo serveru. Každý tarif má pro tyto hodnoty vlastní strop.

## Kvóta úložiště

Snímky se ukládají do hostovaného úložiště bloků, které se u každého předplatného měří ve **fyzicky uložených jedinečných bajtech**: tedy v tom, co zůstane po deduplikaci. Snímky, které sdílejí data, a repozitáře jedné rodiny forků tato data počítají jen jednou. Kvótu jednotlivých tarifů najdete na [stránce s ceníkem](/cs/pricing). Předplatné může mít vlastní odlišnou hodnotu, proto si ověřte skutečné číslo:

```bash
rdc backup usage
```

Registrované (bezplatné) účty nemají hostované úložiště a zálohují do vlastního úložiště S3.

Kvóta se kontroluje před přenosem dat. Snímek, který by ji překročil, server odmítne ve chvíli, kdy stroj žádá o odeslání. Dosáhnout kvóty přesně je povoleno, o jeden bajt navíc už se odmítne. Rozpracovaná odesílání se počítají jako využité místo. Překročení kvóty nikdy nic neodstraní: nová odesílání se zastaví a existující snímky zůstanou.

## Když předplatné skončí

Úložiště záloh přejde do režimu jen pro čtení. Existující snímky lze dál číst a nové se neodesílají. Když placený tarif skončí a účet přejde na tarif Free, data se uchovávají nejméně **30 dní** a pak se odstraní. Když předplatné vyprší bez tohoto přechodu, data se uchovávají **60 dní**. Samotné pozastavení nic neodstraňuje. Vrácení platby u předplatného odstranění pozastaví.

Kopie mezi stroji vytvořené pomocí `rdc repo push` tuto kvótu nevyužívají. Ukládají se do cílového datového úložiště a omezuje je jeho volné místo.

## Související

- [Cíle záloh](/cs/docs/backup-destinations)
- [Zálohování a obnova](/cs/docs/backup-restore)
- [Limity a kvóty](/cs/docs/limits)
