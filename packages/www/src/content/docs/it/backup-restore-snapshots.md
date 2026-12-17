---
title: "Snapshot dei backup"
description: "Come funzionano gli snapshot su chunk storage, quanto pesano sulla quota e cosa non promettono."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: it
sourceHash: "93eb3b20ceede45c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Snapshot dei backup

Uno snapshot è una copia completa e cifrata di un repository in un dato momento. I dati che l'archivio di backup contiene già non vengono mai caricati due volte. Le proprietà qui sotto ne derivano.

## Proprietà

- **Costano solo le modifiche.** La prima esecuzione carica tutti i dati scritti. Le esecuzioni successive caricano solo i dati modificati che l'archivio non contiene già.
- **Un dato identico viene memorizzato una sola volta.** Gli snapshot condividono i dati non modificati, e lo stesso vale per un repository e i suoi [fork](/it/docs/tutorial-forking).
- **Il ripristino non rallenta con l'età.** Ogni snapshot si ripristina direttamente, senza riapplicare una catena di incrementi. Lo spazio mai scritto resta vuoto, quindi un ripristino occupa solo il disco che servono i dati.
- **Ogni snapshot sta in piedi da solo.** Non bisogna conservare alcun backup completo, e nessun incrementale rotto invalida quelli successivi.
- **La verifica è un nuovo calcolo dell'hash.** Vedi [Verifica e riparazione](/it/docs/backup-restore-verify).
- **Un'esecuzione interrotta riprende.** I dati già arrivati non vengono inviati di nuovo.

## Comandi

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opzione | Effetto |
|--------|--------|
| `--dry-run` | Solo pianificazione. Richiede comunque la licenza e un server dell'account |
| `--cold` | Ferma i container attorno al congelamento. Vedi [Snapshot a freddo](/it/docs/backup-restore-cold). Non combinabile con `--dry-run` |
| `--reseed` | Non si fida dell'anchor locale e carica l'intero inventario. Riaddebita la quota |
| `--accept-identity-change` | Accetta l'immagine come nuova base dopo un cambio dell'identità di cifratura del repository o una sua riduzione. Un'esecuzione pianificata non lo porta mai |
| `--bwlimit <rate>` | Limite di caricamento, illimitato per impostazione predefinita |
| `--read-bwlimit <rate>` | Limite sulla lettura dell'immagine dal disco (predefinito `50M`, `0` = illimitato) |
| `--parallelism <n>` | Chunk caricati contemporaneamente (predefinito 4) |
| `--hash-parallelism <n>` | Worker di hashing (predefinito 1, `0` = uno per CPU, fino a 16) |
| `--cpu-limit <percent>` | Tetto della CPU, 1-100 (predefinito 50) |

## Costo

La quota conta i byte unici fisici memorizzati dopo la deduplicazione, quindi trenta snapshot di un repository che cambia lentamente costano quasi quanto uno. `rdc backup usage` mostra i byte memorizzati rispetto alla quota. Le soglie dei piani sono nella [pagina dei prezzi](/it/pricing). Una macchina con licenza gratuita non ha backup ospitato, e i comandi di backup la rifiutano con un messaggio di upgrade.

## Cosa non promette uno snapshot

- **Un repository alla volta.** Due repository dipendenti non vengono catturati come coppia coordinata.
- **Non è replica continua.** Le scritture successive all'ultimo snapshot possono andare perse.
- **Non è WORM certificato.** Le celle vengono scritte in sola creazione, la concessione di una macchina non può eliminare, e l'eliminazione avviene lato server secondo la retention. Questo impedisce a una macchina compromessa di distruggere i propri backup, ma non è una certificazione di conformità.

## Correlati

- [Backup e ripristino](/it/docs/backup-restore)
- [Destinazioni di backup](/it/docs/backup-destinations)
- [Retention e storage](/it/docs/backup-restore-retention)
