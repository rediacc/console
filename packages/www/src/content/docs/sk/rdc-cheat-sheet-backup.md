---
title: Ťahák k zálohovaniu
description: "Rýchly prehľad príkazov rdc na zálohovanie, obnovenie, uchovávanie, plánovanie a migráciu."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: sk
sourceHash: "5b16280c66b92352"
---

# Ťahák k zálohovaniu

Príkazy na snímky, obnovenie, uchovávanie, plány a presúvanie repozitárov medzi strojmi. Snímky sa ukladajú do úložiska blokov, ktoré vyžaduje server účtov a licencovaný repozitár. Všetky voľby ktoréhokoľvek príkazu zobrazí `--help`. Všeobecné príkazy sú v [Ťaháku RDC CLI](/sk/docs/rdc-cheat-sheet).

## Snímky a obnovenie

| Príkaz | Popis |
|---------|-------------|
| `rdc backup snapshot <repo>` | Nahrá snímku: najprv celý inventár, potom zmenené údaje |
| `rdc backup snapshot <repo> --dry-run` | Vypíše, čo by sa nahralo |
| `rdc backup manifests <repo> -o json` | Vypíše uložené snímky s ich repozitárom a strojom |
| `rdc backup browse <repo>` | Vypíše súbory, ktoré repozitár obsahuje |
| `rdc backup verify <repo>` | Overí zálohu podľa úložiska blokov |
| `rdc backup usage` | Uložené bajty oproti kvóte |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Obnoví snímku pod novým názvom a spustí ju |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Odstráni jednu snímku; jej údaje uvoľní ďalšie čistenie |

## Uchovávanie

| Príkaz | Popis |
|---------|-------------|
| `rdc backup retention <repo>` | Zobrazí pravidlá platné pre líniu repozitára |
| `rdc backup retention preview <repo>` | Ukáže, čo by odstránilo ďalšie prečistenie |
| `rdc backup retention set <repo> --keep-daily 7` | Nastaví pravidlá; `--stream <id>` ich obmedzí na jeden prúd |
| `rdc backup retention clear <repo>` | Odstráni pravidlá, takže sa uchová každá snímka |

## Stratégie a plány

Stratégia spája cieľ, plán a režim. `backup schedule` nasadí priradené stratégie na stroj ako časovače.

| Príkaz | Popis |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Vytvorí alebo upraví stratégiu |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Zobrazí alebo odstráni stratégie |
| `rdc backup schedule -m <machine>` | Nasadí stratégie; `--dry-run` ukáže časovače vopred |
| `rdc backup run [<name>] -m <machine>` | Spustí stratégie hneď |
| `rdc backup status [<name>] -m <machine>` | Stav časovačov, posledné výsledky a repozitáre, ktorých zálohovanie sa zastavilo |
| `rdc backup cancel [<name>] -m <machine>` | Zruší bežiace zálohy |

## Presúvanie repozitárov medzi strojmi

| Príkaz | Popis |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Skopíruje na iný stroj ako artefakt zálohy |
| `rdc repo pull <repo>@<machine> --from <machine>` | Stiahne z iného stroja; `--up` ho spustí |
| `rdc repo migrate <repo> --to <machine>` | Presunie repozitár a aktualizuje DNS |
| `--checkpoint` | V tejto verzii sa neprijíma. Aplikácia sa spustí zo svojho disku |
| `--provision <provider>` | Vytvorí cieľ u poskytovateľa cloudu |
| `--bwlimit <limit>` | Obmedzí šírku pásma prenosu, napríklad `10M` |
| `--skip-dns` | Pri migrate: DNS zostane nezmenené |

Odoslaná kópia je artefakt zálohy. Spustite ju cez `rdc backup restore`.

## Súvisiace

- [Zálohovanie a obnovenie](/sk/docs/backup-restore)
- [Ciele zálohovania](/sk/docs/backup-destinations)
- [Ťahák RDC CLI](/sk/docs/rdc-cheat-sheet)
