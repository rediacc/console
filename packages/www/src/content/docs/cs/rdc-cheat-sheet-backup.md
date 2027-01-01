---
title: Tahák pro zálohy
description: "Rychlý přehled příkazů rdc pro zálohy, obnovu, uchovávání, plány a migraci."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: cs
sourceHash: "5b16280c66b92352"
---

# Tahák pro zálohy

Příkazy pro snímky, obnovu, uchovávání, plány a přesouvání repozitářů mezi stroji. Snímky se ukládají do úložiště bloků, které vyžaduje server účtů a licencovaný repozitář. Všechny volby kteréhokoli příkazu vypíšete pomocí `--help`. Obecné příkazy najdete v [Taháku pro RDC CLI](/cs/docs/rdc-cheat-sheet).

## Snímky a obnova

| Příkaz | Popis |
|---------|-------------|
| `rdc backup snapshot <repo>` | Nahraje snímek: nejdřív úplný soupis, pak změněná data |
| `rdc backup snapshot <repo> --dry-run` | Vypíše, co by se nahrálo |
| `rdc backup manifests <repo> -o json` | Vypíše uložené snímky s jejich repozitářem a strojem |
| `rdc backup browse <repo>` | Vypíše soubory v repozitáři |
| `rdc backup verify <repo>` | Ověří zálohu proti úložišti bloků |
| `rdc backup usage` | Uložené bajty vůči kvótě |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Obnoví snímek pod novým názvem a spustí ho |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Odstraní jeden snímek; jeho data uvolní další úklid nepotřebných dat |

## Uchovávání

| Příkaz | Popis |
|---------|-------------|
| `rdc backup retention <repo>` | Ukáže pravidlo vynucované pro linii repozitáře |
| `rdc backup retention preview <repo>` | Ukáže, co by odstranil další úklid |
| `rdc backup retention set <repo> --keep-daily 7` | Nastaví pravidlo; `--stream <id>` ho omezí na jeden proud |
| `rdc backup retention clear <repo>` | Odstraní pravidlo, takže se uchovává každý snímek |

## Strategie a plány

Strategie spojuje cíl, plán a režim. `backup schedule` nasadí přiřazené strategie na stroj jako časovače.

| Příkaz | Popis |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Vytvoří nebo upraví strategii |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Kontrola a odstranění strategií |
| `rdc backup schedule -m <machine>` | Nasadí strategie; `--dry-run` ukáže náhled časovačů |
| `rdc backup run [<name>] -m <machine>` | Spustí strategie hned |
| `rdc backup status [<name>] -m <machine>` | Stav časovačů, poslední výsledky a repozitáře, jejichž zálohování se zastavilo |
| `rdc backup cancel [<name>] -m <machine>` | Zruší běžící zálohy |

## Přesouvání repozitářů mezi stroji

| Příkaz | Popis |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Zkopíruje na jiný stroj jako zálohový artefakt |
| `rdc repo pull <repo>@<machine> --from <machine>` | Stáhne z jiného stroje; `--up` ho spustí |
| `rdc repo migrate <repo> --to <machine>` | Přesune repozitář a aktualizuje DNS |
| `--checkpoint` | V této verzi se nepřijímá. Aplikace se spustí ze svého disku |
| `--provision <provider>` | Vytvoří cíl u poskytovatele cloudu |
| `--bwlimit <limit>` | Omezí přenosovou rychlost, například `10M` |
| `--skip-dns` | U migrate: ponechá DNS beze změny |

Kopie přenesená pomocí push je zálohový artefakt. Spustíte ji pomocí `rdc backup restore`.

## Související

- [Zálohování a obnova](/cs/docs/backup-restore)
- [Cíle záloh](/cs/docs/backup-destinations)
- [Tahák pro RDC CLI](/cs/docs/rdc-cheat-sheet)
