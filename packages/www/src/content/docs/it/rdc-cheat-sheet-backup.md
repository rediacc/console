---
title: Cheat sheet dei backup
description: "Riferimento rapido ai comandi rdc per backup, ripristino, retention, pianificazione e migrazione."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: it
sourceHash: "22a622101e3c983b"
sourceCommit: "f54dc894fbcf5e4c3056cb49550bef1cf1d3ba51"
---

# Cheat sheet dei backup

Comandi per snapshot, ripristini, retention, pianificazioni e spostamento dei repository tra macchine. Gli snapshot vanno nel chunk store, che richiede un server account e un repository con licenza. Esegui qualsiasi comando con `--help` per ogni opzione. Per i comandi generali vedi la [cheat sheet della CLI RDC](/it/docs/rdc-cheat-sheet).

## Snapshot e ripristino

| Comando | Descrizione |
|---------|-------------|
| `rdc backup snapshot <repo>` | Carica uno snapshot: prima l'inventario completo, poi i dati modificati |
| `rdc backup snapshot <repo> --dry-run` | Riporta cosa verrebbe caricato |
| `rdc backup manifests <repo> -o json` | Elenca gli snapshot memorizzati con il loro repository e la loro macchina |
| `rdc backup browse <repo>` | Elenca i file contenuti in un repository |
| `rdc backup verify <repo>` | Verifica il backup rispetto al chunk store |
| `rdc backup usage` | Byte memorizzati rispetto alla quota |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Ripristina uno snapshot con un nuovo nome e lo avvia |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Elimina uno snapshot; la successiva garbage collection libera i suoi dati |

## Retention

| Comando | Descrizione |
|---------|-------------|
| `rdc backup retention <repo>` | Mostra la policy applicata a una linea di repository |
| `rdc backup retention preview <repo>` | Mostra cosa eliminerebbe la prossima pulizia |
| `rdc backup retention set <repo> --keep-daily 7` | Dichiara una policy; `--stream <id>` la limita a un flusso |
| `rdc backup retention clear <repo>` | Rimuove la policy, così ogni snapshot viene conservato |

## Strategie e pianificazioni

Una strategia lega una destinazione, una pianificazione e una modalità. `backup schedule` distribuisce le strategie associate a una macchina come timer.

| Comando | Descrizione |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Crea o aggiorna una strategia |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Ispeziona o elimina le strategie |
| `rdc backup schedule -m <machine>` | Distribuisce le strategie; `--dry-run` mostra l'anteprima dei timer |
| `rdc backup run [<name>] -m <machine>` | Esegue subito le strategie |
| `rdc backup status [<name>] -m <machine>` | Stato dei timer, risultati recenti e repository il cui backup si è fermato |
| `rdc backup cancel [<name>] -m <machine>` | Annulla i backup in esecuzione |

## Spostare repository tra macchine

| Comando | Descrizione |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Copia su un'altra macchina come artefatto di backup |
| `rdc repo pull <repo>@<machine> --from <machine>` | Scarica da un'altra macchina; `--up` la avvia |
| `rdc repo migrate <repo> --to <machine>` | Sposta un repository e aggiorna il DNS |
| `--checkpoint` | Su push, pull o migrate: conserva lo stato della memoria dei processi |
| `--provision <provider>` | Crea la destinazione presso un provider cloud |
| `--bwlimit <limit>` | Limita la banda di trasferimento, come `10M` |
| `--skip-dns` | Su migrate: lascia invariato il DNS |

Una copia inviata con push è un artefatto di backup. Avviala con `rdc backup restore`.

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Destinazioni di backup](/it/docs/backup-destinations)
- [Cheat sheet della CLI RDC](/it/docs/rdc-cheat-sheet)
