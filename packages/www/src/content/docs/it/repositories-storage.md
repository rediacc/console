---
title: "Storage e dimensionamento del repository"
description: "Ridimensiona un repository, restituisci al pool lo spazio liberato con il trim e lascia che la macchina faccia crescere e sottoponga a trim i repository automaticamente."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: it
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Storage e dimensionamento del repository

La dimensione di un repository è un massimo, non un'allocazione: il repository usa spazio del datastore solo per i dati effettivamente scritti. Tre strumenti la gestiscono: il ridimensionamento per il massimo, il trim per restituire i blocchi liberati al pool e una policy di dimensione che fa entrambe le cose automaticamente.

## Ridimensionare

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` funziona mentre il repository è montato e non può ridurre. `repo resize` richiede il repository smontato (`rdc repo down my-app --unmount`).

## Recuperare spazio con il trim

Eliminare file dentro un repository libera spazio solo per quel repository. `repo trim` restituisce quei blocchi al pool condiviso del datastore, online e senza fermo.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Un repository con un backup attivo viene saltato e segnalato, perché il backup fa ancora riferimento ai suoi blocchi.
- Un secondo trim subito dopo il primo riporta 0 byte. È previsto.
- `--docker` non rimuove mai le immagini con tag. `--docker-volumes` rimuove anche i volumi inutilizzati, il che elimina dati, ed è disponibile solo dalla CLI. `--docker` viene eseguito anche durante un backup.

Per una pulizia più profonda dello storage Docker di un repository, usa `rdc repo prune` (una simulazione finché non si passa `--apply`).

## Policy di dimensione automatica

Una policy abilita la crescita automatica online e i trim pianificati. La macchina applica le policy ogni pochi minuti.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Flag | Significato | Predefinito |
|---|---|---|
| `--auto-grow` | Cresce online quando il filesystem supera la soglia | disattivato |
| `--max-quota` | Tetto della crescita automatica. Obbligatorio con `--auto-grow`: impostarlo equivale al consenso a sovradimensionare il pool | nessuno |
| `--grow-threshold` | Percentuale di filesystem usato che attiva una crescita | 85 |
| `--grow-step` | Crescita per passo: assoluta (`10G`) o percentuale (`20%`) | 20% |
| `--grow-when-free-bytes` | Cresce anche quando lo spazio libero scende sotto questa dimensione | disattivato |
| `--auto-trim` | Esegue trim pianificati | disattivato |
| `--trim-interval` | Ore minime tra due trim | 24 |

Protezioni:

- La crescita automatica rifiuta quando lo spazio libero del pool è sotto una riserva.
- La crescita automatica attende tra due crescite dello stesso repository e non supera mai `--max-quota`.
- Nulla si riduce automaticamente. Ridurre il massimo resta un `repo resize` manuale con il repository smontato.
- Un'impostazione per repository sostituisce il valore predefinito della macchina, e un `policy set` ripetuto cambia solo i flag passati.

Lo stesso comando imposta i [limiti di risorse](/it/docs/repositories-limits).

## Correlati

- [Repository](/it/docs/repositories)
- [Pulizia](/it/docs/pruning)
- [Monitoraggio](/it/docs/monitoring)
