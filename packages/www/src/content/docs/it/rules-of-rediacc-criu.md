---
title: "Regole della migrazione live"
description: "In questa versione la memoria dei container non viene salvata: cosa fa --checkpoint e cosa significa per un'app."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: it
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Regole della migrazione live

> In questa versione la memoria dei container in esecuzione non viene né salvata né ripristinata. Ogni app si avvia dal suo disco.

| Comando | Effetto |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo up <repo> --skip-checkpoint` | Nessun effetto in questa versione: l'app si avvia sempre dal suo disco. |
| `renet hub start --checkpoint` e l'etichetta `rediacc.hub.checkpoint` | Nessun effetto in questa versione: un container inattivo viene rimosso e il suo workspace resta. |
| L'etichetta `rediacc.checkpoint=true` | Nessun effetto in questa versione: non salva nulla e non dà al container alcun diritto in più. L'avvio dell'app lo segnala. |

## Cosa significa per un'app

- **Con un arresto la memoria si perde.** Ciò che un container tiene solo in memoria si perde dopo un arresto, uno spostamento o un avvio su un'altra macchina, e un fork non lo riceve. Tieni in un volume tutto ciò che deve sopravvivere.
- **Finiscono anche le connessioni.** Ogni connessione duratura (pool di database, websocket, code) deve riconnettersi da sola. Usa librerie che lo fanno.
- **Una copia di un'app in esecuzione** contiene ciò che è sul disco in quel momento, come dopo un'interruzione di corrente. Per una copia che contenga tutto, ferma prima l'app.
- **Diritti.** Un servizio che ha bisogno per sé di una capability come `NET_ADMIN` la indica nel suo file compose con `cap_add`. [Etichette di capability](/it/docs/services-privileges#capability-labels) dice quali sono accettate.
- **Le policy di riavvio** vengono gestite automaticamente. Lasciale stare.
- **Indirizzi.** Connettiti agli altri servizi tramite il nome del servizio, non tramite i nomi DNS di Docker.

## Memoria salvata da una versione precedente

Un'app può ancora conservare la memoria salvata da una versione precedente. L'avvio successivo non la usa: la mette da parte nel volume, e l'app si avvia dal suo disco. L'avvio indica il comando che la elimina.

## Correlati

- [Regole di Rediacc](/it/docs/rules-of-rediacc)
- [Backup e ripristino](/it/docs/backup-restore)
- [Repository](/it/docs/repositories)
- [Tutorial sulla migrazione live](/it/docs/tutorial-live-migration)
