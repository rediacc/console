---
title: Lagring och storlek för repositoryn
description: Ändra storleken på ett repository, lämna tillbaka frigjort utrymme till poolen med trim och låt maskinen utöka och trimma repositoryn automatiskt.
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: sv
sourceHash: "b29fc2faf638eb21"
---

# Lagring och storlek för repositoryn

Ett repositorys storlek är ett maximum, inte en tilldelning: repositoryt använder bara utrymme i datalagret för data som faktiskt har skrivits. Tre verktyg hanterar det: storleksändring för maximum, trim för att lämna tillbaka frigjorda block till poolen och en storlekspolicy som gör båda delarna automatiskt.

## Ändra storlek

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` fungerar medan repositoryt är monterat och kan inte minska storleken. `repo resize` kräver att repositoryt först avmonteras (`rdc repo down my-app --unmount`).

## Frigör utrymme med trim

Att ta bort filer inne i ett repository frigör utrymme bara för det repositoryt. `repo trim` lämnar tillbaka blocken till datalagrets delade pool, i drift och utan driftstopp.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Ett repository med en pågående säkerhetskopiering hoppas över och rapporteras, eftersom säkerhetskopian fortfarande hänvisar till dess block.
- En andra trim direkt efter den första rapporterar 0 byte. Det är väntat.
- `--docker` tar aldrig bort taggade avbildningar. `--docker-volumes` tar även bort oanvända volymer, vilket raderar data, och finns bara i CLI:t. `--docker` körs även under en säkerhetskopiering.

Vill du rensa ett repositorys Docker-lagring grundligare använder du `rdc repo prune` (en torrkörning tills du anger `--apply`).

## Automatisk storlekspolicy

En policy slår på automatisk utökning i drift och schemalagda trimningar. Maskinen tillämpar policyer med några minuters mellanrum.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Flagga | Betydelse | Standard |
|---|---|---|
| `--auto-grow` | Utöka i drift när filsystemet passerar tröskeln | av |
| `--max-quota` | Tak för automatisk utökning. Krävs med `--auto-grow`: att ange det är att samtycka till att poolen övertecknas | inget |
| `--grow-threshold` | Andel använt filsystem i procent som utlöser en utökning | 85 |
| `--grow-step` | Utökning per steg: absolut (`10G`) eller en procentandel (`20%`) | 20 % |
| `--grow-when-free-bytes` | Utöka även när det lediga utrymmet faller under den här storleken | av |
| `--auto-trim` | Kör schemalagda trimningar | av |
| `--trim-interval` | Minsta antal timmar mellan trimningar | 24 |

Spärrar:

- Automatisk utökning nekas när poolens lediga utrymme är mindre än en reserv.
- Automatisk utökning väntar mellan två utökningar av samma repository och går aldrig över `--max-quota`.
- Ingenting minskar automatiskt. Att sänka maximum är fortfarande en manuell `repo resize` med repositoryt avmonterat.
- En inställning per repository går före standardvärdet för hela maskinen, och en upprepad `policy set` ändrar bara de flaggor som anges.

Samma kommando ställer in [resursgränser](/sv/docs/repositories-limits).

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [Rensning](/sv/docs/pruning)
- [Övervakning](/sv/docs/monitoring)
