---
title: "Snímky záloh"
description: "Jak fungují snímky v úložišti bloků, kolik zaberou z kvóty a co nezaručují."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: cs
sourceHash: "0d7c86a79b40bf93"
---

# Snímky záloh

Snímek je úplná šifrovaná kopie repozitáře k určitému okamžiku. Data, která úložiště záloh už má, se nikdy nenahrávají dvakrát. Z toho vyplývají následující vlastnosti.

## Vlastnosti

- **Kvótu čerpají jen změny.** První běh nahraje všechna zapsaná data. Další běhy nahrají jen data, která se změnila a která úložiště ještě nemá.
- **Stejná data se ukládají jednou.** Snímky sdílejí nezměněná data a stejně tak repozitář a jeho [forky](/cs/docs/tutorial-forking).
- **Obnovení starších snímků není pomalejší.** Každý snímek se obnovuje přímo, bez přehrávání řetězce přírůstků. Místo, do kterého se nikdy nezapsalo, zůstává prázdné, takže obnovení zabere jen tolik disku, kolik data potřebují.
- **Každý snímek stojí sám o sobě.** Není třeba uchovávat žádnou plnou zálohu a pozdější snímky nemůže znehodnotit žádný poškozený přírůstek.
- **Ověření porovná každou uloženou část s jejím kontrolním součtem.** Viz [Ověření a oprava](/cs/docs/backup-restore-verify).
- **Přerušený běh pokračuje.** Data, která už dorazila, se neposílají znovu.

## Příkazy

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Volba | Účinek |
|--------|--------|
| `--dry-run` | Vypíše jen plán. I tak vyžaduje licenci a server účtů |
| `--cold` | Během zmrazení zastaví kontejnery. Viz [Studené snímky](/cs/docs/backup-restore-cold). Nelze kombinovat s `--dry-run` |
| `--reseed` | Ignoruje místní kotvu a nahraje celý inventář. Data se do kvóty započítají znovu |
| `--accept-identity-change` | Přijme obraz jako nový výchozí stav poté, co se změní šifrovací identita repozitáře nebo se repozitář zmenší. Plánovaný běh tuto volbu nikdy nemá |
| `--bwlimit <rate>` | Limit rychlosti nahrávání, ve výchozím stavu neomezený |
| `--read-bwlimit <rate>` | Limit rychlosti čtení obrazu z disku (výchozí `50M`, `0` = bez omezení) |
| `--parallelism <n>` | Počet bloků nahrávaných najednou (výchozí 4) |
| `--hash-parallelism <n>` | Počet hashovacích vláken (výchozí 1, `0` = jedno na procesor, nejvýše 16) |
| `--cpu-limit <percent>` | Strop zatížení procesoru, 1-100 (výchozí 50) |

## Spotřeba kvóty

Do kvóty se počítají fyzicky uložené jedinečné bajty po deduplikaci, takže třicet snímků pomalu se měnícího repozitáře zabere téměř stejně jako jeden. `rdc backup usage` ukazuje uložené bajty vůči kvótě. Limity tarifů najdete na [stránce s ceníkem](/cs/pricing). Stroj s licencí Free nemá hostované zálohy a příkazy pro zálohování ho odmítnou se zprávou o přechodu na vyšší tarif.

## Co snímek nezaručuje

- **Jeden repozitář najednou.** Dva na sobě závislé repozitáře se nezachytí jako koordinovaný pár.
- **Nejde o průběžnou replikaci.** Zápisy od posledního snímku se mohou ztratit.
- **Není to certifikované WORM.** Buňky lze jen nově zapsat, oprávnění stroje odstraňování neumožňuje a odstraňování probíhá na straně serveru podle pravidel uchovávání. Kompromitovaný stroj tak nemůže zničit své zálohy, ale není to certifikace shody.

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Cíle záloh](/cs/docs/backup-destinations)
- [Uchovávání a úložiště](/cs/docs/backup-restore-retention)
