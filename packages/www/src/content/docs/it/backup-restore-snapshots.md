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
sourceHash: "5855f1495a5b6d85"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Snapshot dei backup

Uno snapshot taglia l'immagine del repository in celle di dimensione fissa. Ogni cella è un buco, cioè non vi è mai stato scritto nulla, oppure è memorizzata con una chiave che è lo SHA-256 del suo testo cifrato. Le proprietà qui sotto ne derivano.

## Proprietà

- **Costano solo le modifiche.** La prima esecuzione carica ogni cella scritta. Le esecuzioni successive leggono solo gli extent modificati e caricano le celle che lo store non contiene.
- **Un dato identico viene memorizzato una sola volta.** Gli snapshot che condividono una cella condividono l'oggetto, e lo stesso vale per un repository e i suoi [fork](/it/docs/tutorial-forking).
- **Il ripristino non rallenta con l'età.** Uno snapshot si risolve in un elenco completo di celle che viene recuperato direttamente. Un buco resta un buco, quindi un'immagine sparsa si ripristina sparsa.
- **Ogni snapshot sta in piedi da solo.** Non bisogna conservare alcun backup completo, e nessun incrementale rotto invalida quelli successivi.
- **La verifica è un nuovo calcolo dell'hash.** Vedi [Verifica e riparazione](/it/docs/backup-restore-verify).
- **Un'esecuzione interrotta riprende.** Le celle già arrivate non vengono inviate di nuovo.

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
| `--accept-identity-change` | Accetta l'immagine come nuova base dopo un cambio di identità LUKS o una riduzione. Un'esecuzione pianificata non lo porta mai |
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
