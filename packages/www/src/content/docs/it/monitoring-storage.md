---
title: "Monitoraggio: salute dello storage e scrub"
description: "Leggi il report sulla salute dello storage per quota, spazio condiviso e recuperabile, e controlla lo scrub settimanale di integrità del datastore."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: it
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Monitoraggio: salute dello storage e scrub

Un repository occupa disco solo per i dati che contiene, e i fork condividono con il genitore i dati non modificati. Il report sulla salute dello storage mostra quanto costa davvero ogni repository al pool, e lo scrub settimanale rileva la corruzione silenziosa.

## Report sulla salute dello storage

```bash
rdc machine status server-1 --storage-health
```

| Colonna | Significato |
|---|---|
| Quota | Dimensione massima a cui il repository può crescere |
| Allocated | Ciò che il repository occupa ora nel pool |
| Unique | Dati posseduti solo da questo repository |
| Shared | Dati condivisi con i fork e con altri repository correlati |
| Reclaimable | Spazio allocato non più usato; [`rdc repo trim`](/it/docs/repositories-storage#reclaim-space-with-trim) lo restituisce. `-` quando è smontato |
| Discards | Indica se lo spazio liberato nel repository torna al pool |
| Divergence | Quota del repository che appartiene solo a esso |
| Frag | Punteggio di frammentazione; solo informativo |

Quota e allocazione differiscono di proposito. Un repository con una quota di 20 GB che ne memorizza 6 costa al pool circa 6 GB, quindi la quota totale può superare la dimensione del pool.

Sotto la tabella, un riepilogo del pool mostra il livello di riempimento e quanto spazio bloccano gli snapshot di backup. Mentre un backup è in corso, il suo snapshot continua a fare riferimento ai dati condivisi, quindi eliminazioni e trim liberano meno spazio fino alla fine del ciclo. Gli snapshot obsoleti dei backup interrotti vengono rimossi automaticamente, oppure con `rdc machine prune`. Un secondo riepilogo indica dimensione virtuale, dati unici, dati condivisi ed efficienza. Un'efficienza vicina al 100% è normale per molti fork di uno stesso genitore.

La scansione richiede da 5 a 15 secondi.

### Sulla frammentazione

La colonna Frag risulta alta con i carichi di database e container e non prevede la velocità di lettura sugli SSD. Di proposito non esiste alcun comando di deframmentazione: deframmentare impedirebbe a fork e snapshot di condividere i dati e può gonfiare l'uso del pool.

## Scrub settimanale

Ogni macchina esegue ogni settimana uno scrub di integrità del proprio datastore, la domenica alle 02:00 ora della macchina con un ritardo casuale fino a un'ora, a priorità I/O inattiva. Prevedi circa 8 minuti ogni 100 GB su SSD. La pianificazione viene configurata automaticamente quando l'agente Rediacc viene installato o aggiornato.

L'ultimo risultato compare come `scrub_status` in `rdc machine status server-1 --system --output json`.

| Stato | Significato |
|---|---|
| `ok` | L'ultimo scrub non ha trovato errori |
| `never_run` | Lo scrub è pianificato ma non è ancora stato eseguito |
| `overdue` | L'ultimo scrub risale a più di 14 giorni fa |
| `errors_found` | Checksum non corrispondenti; vedi `total_errors` e `uncorrectable` |
| `failed` | Lo scrub è terminato con un errore |

Un blocco non correggibile non si può riparare, perché un datastore su un singolo disco non conserva una seconda copia. Ripristina il repository interessato dall'ultimo backup ([Backup e ripristino](/it/docs/backup-restore)).

### Eseguire subito uno scrub

Dopo un'interruzione di corrente o una migrazione del disco:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Il comando termina quando lo scrub è finito e non stampa alcun risultato. Leggi il risultato in `scrub_status`.

## Correlati

- [Monitoraggio](/it/docs/monitoring)
- [Repository](/it/docs/repositories)
- [Limiti](/it/docs/limits)
