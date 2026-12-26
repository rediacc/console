---
title: "Ögonblicksbilder"
description: "Hur ögonblicksbilder i lagret för datablock fungerar, vad de kostar av kvoten och vad de inte lovar."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: sv
sourceHash: "0d7c86a79b40bf93"
---

# Ögonblicksbilder

En ögonblicksbild är en fullständig, krypterad kopia av ett repository vid en viss tidpunkt. Data som lagret för säkerhetskopior redan har laddas aldrig upp två gånger. Egenskaperna nedan följer av det.

## Egenskaper

- **Bara ändringar kostar något.** Den första körningen laddar upp all skriven data. Senare körningar laddar bara upp data som har ändrats och som lagret inte redan har.
- **Identisk data lagras en gång.** Ögonblicksbilder delar sina oförändrade data, och det gör även ett repository och dess [forkar](/sv/docs/tutorial-forking).
- **Återställningar blir inte långsammare med åldern.** Varje ögonblicksbild återställs direkt, utan att någon kedja av inkrement spelas upp. Utrymme som aldrig har skrivits förblir tomt, så en återställning tar bara det diskutrymme som innehållet kräver.
- **Varje ögonblicksbild står för sig själv.** Ingen fullständig säkerhetskopia måste sparas, och ett trasigt inkrement gör inga senare ogiltiga.
- **Verifieringen kontrollerar varje lagrad del mot dess kontrollsumma.** Se [Verifiera och reparera](/sv/docs/backup-restore-verify).
- **En avbruten körning återupptas.** Data som redan har kommit fram skickas inte igen.

## Kommandon

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Alternativ | Effekt |
|--------|--------|
| `--dry-run` | Visar bara planen. Kräver ändå licensen och en kontoserver |
| `--cold` | Stoppar containrarna kring frysningen. Se [Kalla ögonblicksbilder](/sv/docs/backup-restore-cold). Kan inte kombineras med `--dry-run` |
| `--reseed` | Litar inte på det lokala ankaret och laddar upp hela inventariet. Belastar kvoten igen |
| `--accept-identity-change` | Tar avbildningen som ny utgångspunkt efter att repositoryts krypteringsidentitet har ändrats eller repositoryt har krympt. En schemalagd körning använder aldrig det |
| `--bwlimit <rate>` | Tak för uppladdningen, obegränsat som standard |
| `--read-bwlimit <rate>` | Tak för läsningen av avbildningen från disk (standard `50M`, `0` = obegränsat) |
| `--parallelism <n>` | Antal datablock som laddas upp samtidigt (standard 4) |
| `--hash-parallelism <n>` | Antal parallella processer för hashning (standard 1, `0` = en per CPU, högst 16) |
| `--cpu-limit <percent>` | CPU-tak, 1-100 (standard 50) |

## Kostnad

Kvoten räknar fysiskt unika lagrade byte efter deduplicering, så trettio ögonblicksbilder av ett repository som ändras långsamt kostar nästan lika mycket som en. `rdc backup usage` visar lagrade byte mot kvoten. Hur mycket som ingår i planerna står på [prissidan](/sv/pricing). En maskin med gratislicens har ingen säkerhetskopiering hos Rediacc, och kommandona för säkerhetskopiering nekar den med ett meddelande om uppgradering.

## Vad en ögonblicksbild inte lovar

- **Ett repository i taget.** Två repositoryn som beror på varandra fångas inte som ett samordnat par.
- **Ingen kontinuerlig replikering.** Skrivningar efter den senaste ögonblicksbilden kan gå förlorade.
- **Inte certifierad WORM.** Celler kan bara skapas, inte skrivas över, maskinens behörighet kan inte ta bort, och borttagning sker på servern enligt lagringstiden. Det hindrar en komprometterad maskin från att förstöra sina säkerhetskopior, men det är ingen certifiering av regelefterlevnad.

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Mål för säkerhetskopior](/sv/docs/backup-destinations)
- [Lagringstid och lagring](/sv/docs/backup-restore-retention)
