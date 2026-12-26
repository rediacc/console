---
title: "Regole della migrazione live"
description: "Cosa fa rdc con --checkpoint e --skip-checkpoint in questa versione, e cosa richiedeva l'opzione finora."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: it
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Regole della migrazione live

> `--checkpoint` non è accettato in questa versione. L'app si avvia dal suo disco. Questa pagina descrive ciò che potrebbe tornare in una versione successiva.

| Comando | Effetto |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Viene rifiutato in questa versione. L'app si avvia dal suo disco. |
| `rdc repo up <repo> --skip-checkpoint` | Nessun effetto in questa versione: l'app si avvia sempre dal suo disco. |

## In una versione successiva

L'opzione potrebbe tornare in una versione successiva. Ecco cosa richiedeva finora.

Checkpoint e ripristino (CRIU) salvano lo stato di memoria dei container in esecuzione perché proseguano da dove si erano fermati, sulla stessa macchina o su un'altra. È facoltativo per container, e le applicazioni devono tollerare le interruzioni di connessione che un ripristino causa.

### Aderire con un'etichetta

Aggiungi `rediacc.checkpoint=true` a ogni container di cui va conservato lo stato del processo. Un container senza l'etichetta, come un database o una cache, riparte da zero e si riprende con i propri meccanismi (un write-ahead log o un append-only file). CRIU viene installato da `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Non impostare a mano le capability CRIU. `renet compose` aggiunge il minimo necessario a un container con l'etichetta: un piccolo insieme di capability aggiuntive, nessun confinamento AppArmor e il namespace utente dell'host. Un container senza l'etichetta mantiene la postura più rigida predefinita. Il profilo seccomp predefinito di Docker resta in vigore.

### Flussi di checkpoint

`repo up` ripristina automaticamente i dati del checkpoint quando esistono. L'immagine della memoria viene ricaricata solo se sul disco non è stato eseguito nulla da quando è stata acquisita. Altrimenti l'app si avvia dal suo disco, e rdc lo segnala. Il ripristino segue il `depends_on` di compose: prima partono e diventano integri i database, poi vengono ripristinati i container applicativi con l'etichetta.

Un processo ripristinato che mantiene gli indirizzi del genitore raggiunge invece i servizi propri del fork, quindi usa i dati del fork e mai quelli del genitore.

### Scrivere applicazioni che sopravvivono a un ripristino

- **Dopo un ripristino le connessioni TCP sono obsolete.** Nessun flusso supportato preserva le connessioni stabilite, quindi ogni connessione persistente (pool di database, websocket, code) deve gestire `ECONNRESET` e riconnettersi.
- Usa librerie di connection pool che si riconnettono automaticamente.
- Aggiungi una rete di sicurezza per gli errori di socket obsoleto sollevati dagli interni delle librerie, come un gestore `uncaughtException` in Node.js.
- Lascia stare le policy di riavvio. Vengono gestite automaticamente.
- Connettiti agli altri servizi tramite il nome del servizio, non tramite i nomi DNS di Docker.

Il [template heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) è un'implementazione di riferimento.

### Limiti di checkpoint e ripristino

I checkpoint hanno questi vincoli:

- **Kernel.** Linux 6.1 o successivo su entrambe le macchine.
- **Rete host.** Un container con configurazioni di rete personalizzate non può essere sottoposto a checkpoint.
- **Memoria.** Il checkpoint ha la dimensione della memoria residente del processo. Un processo che mette in cache 4 GB produce un checkpoint da 4 GB.
- **Fork live sulla stessa macchina.** `rdc repo fork <name> --tag <tag> --checkpoint` seguito da `rdc repo up` funziona mentre il genitore è in esecuzione. Ogni processo ripristinato viene reindirizzato dagli indirizzi del genitore a quelli propri del fork, e il primo riuso di una connessione TCP ripristinata fallisce comunque.

## Correlati

- [Regole di Rediacc](/it/docs/rules-of-rediacc)
- [Backup e ripristino](/it/docs/backup-restore)
- [Repository](/it/docs/repositories)
- [Tutorial sulla migrazione live](/it/docs/tutorial-live-migration)
