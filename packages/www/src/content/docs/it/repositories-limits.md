---
title: "Limiti di risorse del repository"
description: "Limita la memoria, la CPU, l'I/O su disco e il numero di processi di un repository, e dagli un volume in RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: it
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Limiti di risorse del repository

Per impostazione predefinita un repository non ha alcun limite di memoria, CPU o I/O, quindi un repository molto attivo può sottrarre risorse all'host e a ogni altro repository che ospita. Un limite vincola il repository nel suo insieme: i suoi container, i suoi `up()` e `down()` del Rediaccfile e il suo volume in RAM.

## Impostare i limiti

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Significato |
|---|---|
| `--memory-max` | Tetto di memoria (`10G`). Al tetto, uno dei container del repository viene terminato per OOM e nulla fuori dal repository |
| `--memory-high` | Soglia di rallentamento sotto il tetto, oltre la quale la memoria viene recuperata con più decisione |
| `--cpu-max` | Tetto di CPU in core (`4`, `2.5`) o in percentuale (`250%`) |
| `--io-max` | Tetto del disco: qualsiasi sottoinsieme di `rbps=`, `wbps=` (byte al secondo), `riops=`, `wiops=` (operazioni al secondo) |
| `--pids-max` | Tetto dei processi |
| `--ram-volume` | Dimensione del volume in RAM (vedi sotto) |
| `--clear-limits` | Rimuove ogni limite e il volume in RAM |
| `--force` | Consente un tetto di memoria inferiore all'uso attuale del repository |

- Il valore `max` rimuove un singolo limite, per esempio `--memory-max max` o `--io-max wbps=max`.
- Una modifica si applica al repository in esecuzione senza riavvio.
- Quando il tetto viene raggiunto, viene terminato solo il container che contiene il processo più grande. Gli altri container e tutti gli altri repository continuano a funzionare.
- `rdc machine status` mostra l'uso di memoria rispetto al tetto, le terminazioni OOM e il volume in RAM, e nomina ogni repository senza un tetto di memoria.

## Chi può cambiare i limiti

Né i container del repository, né il suo Rediaccfile, né le sue sessioni di terminale possono leggere o modificare i limiti. Un agente IA che modifica i limiti di un repository grand richiede `REDIACC_ALLOW_GRAND_REPO`, come per una concessione di percorso. Per un fork non serve nulla.

Un fork eredita i limiti e il volume in RAM del genitore, quindi il fork di un repository con limiti non gira mai senza limiti.

## Volume in RAM

`--ram-volume 8G` dà al repository un disco in RAM in `.ram` all'interno del suo mount. Un container vi collega un percorso come per qualsiasi percorso del repository, per esempio `./.ram/data:/var/lib/data`.

Le sue pagine contano nel tetto di memoria, quindi il tetto deve restare di almeno 1 GB sopra la dimensione del volume. `--memory-max 10G --ram-volume 8G` è accettato, e `--memory-max 8G --ram-volume 8G` viene rifiutato.

| Evento | Cosa si perde |
|---|---|
| `repo down --unmount`, riavvio pianificato | Tutto ciò che `down()` non salva |
| Crash, perdita di alimentazione, riavvio imprevisto | Tutto dall'ultimo `down()` |
| Backup o fork | Il volume non fa parte dell'immagine. L'`up()` di un fork ripristina dall'ultimo salvataggio del genitore |

Finché il volume è montato, `up()` e `down()` ricevono `REDIACC_RAM_DIR`. Lo schema: in `up()`, ripristina i dati salvati in `$REDIACC_RAM_DIR` solo quando `$REDIACC_RAM_DIR/.restored` manca, poi crea quel marcatore. In `down()`, ferma i servizi, poi copia i dati in una directory salvata nel repository.

## Egress dei fork

`--egress <policy>` imposta cosa un fork può raggiungere in rete: `none`, `registry`, `open`, oppure un elenco di host separati da virgole. `--egress-shells bound|exempt` sceglie se le shell del terminale e di VS Code seguono quella policy.

## Correlati

- [Repository](/it/docs/repositories)
- [Storage e dimensionamento](/it/docs/repositories-storage)
- [Servizi](/it/docs/services)
