---
title: "Regole della migrazione live"
description: "Etichetta i container per checkpoint e ripristino, e scrivi applicazioni che sopravvivono a un ripristino."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: it
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Regole della migrazione live

Checkpoint e ripristino (CRIU) salvano lo stato di memoria dei container in esecuzione perché proseguano da dove si erano fermati, sulla stessa macchina o su un'altra. È facoltativo per container, e le applicazioni devono tollerare le interruzioni di connessione che un ripristino causa.

## Aderire con un'etichetta

Aggiungi `rediacc.checkpoint=true` a ogni container di cui va conservato lo stato del processo. Un container senza l'etichetta, come un database o una cache, riparte da zero e si riprende con i propri meccanismi (un write-ahead log o un append-only file). CRIU viene installato da `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Non impostare a mano le capability CRIU. `renet compose` aggiunge il minimo necessario a un container con l'etichetta: un piccolo insieme di capability aggiuntive, nessun confinamento AppArmor e il namespace utente dell'host. Un container senza l'etichetta mantiene la postura più rigida predefinita. Il profilo seccomp predefinito di Docker resta in vigore.

## Flussi di checkpoint

| Comando | Effetto |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Salva lo stato dei processi prima di fermarsi. Il successivo `repo up` lo ripristina. È il flusso principale sulla stessa macchina. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Cattura lo stato di memoria e disco dei container con l'etichetta e trasferisce il volume. Il ripristino avviene sulla destinazione. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Clona in un fork lo stato del genitore in esecuzione. Il `repo up` del fork lo ripristina mentre il genitore continua a funzionare. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Sposta un repository con il suo stato dei processi. |
| `rdc repo up <repo> --skip-checkpoint` | Ignora lo stato salvato e parte da zero. |

`repo up` ripristina automaticamente i dati del checkpoint quando esistono. Il ripristino segue il `depends_on` di compose: prima partono e diventano integri i database, poi vengono ripristinati i container applicativi con l'etichetta.

Un processo ripristinato che mantiene gli indirizzi loopback del genitore viene reindirizzato a quelli propri del fork, quindi usa i dati del fork e mai quelli del genitore.

## Scrivere applicazioni che sopravvivono a un ripristino

- **Dopo un ripristino le connessioni TCP sono obsolete.** Nessun flusso supportato preserva le connessioni stabilite, quindi ogni connessione persistente (pool di database, websocket, code) deve gestire `ECONNRESET` e riconnettersi.
- Usa librerie di connection pool che si riconnettono automaticamente.
- Aggiungi una rete di sicurezza per gli errori di socket obsoleto sollevati dagli interni delle librerie, come un gestore `uncaughtException` in Node.js.
- Lascia stare le policy di riavvio. Vengono gestite automaticamente.
- Connettiti agli altri servizi tramite il nome del servizio, non tramite i nomi DNS di Docker.

Il [template heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) è un'implementazione di riferimento.

## Correlati

- [Regole di Rediacc](/it/docs/rules-of-rediacc)
- [Backup e ripristino](/it/docs/backup-restore)
- [Repository](/it/docs/repositories)
- [Tutorial sulla migrazione live](/it/docs/tutorial-live-migration)
