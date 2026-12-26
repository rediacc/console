---
title: Job, ticket e polling
description: Come i comandi del piano macchina vengono eseguiti come job, come i client si ricollegano e cosa succede ai passaggi successivi
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: it
sourceHash: "5d54f2b562339fb8"
sourceCommit: "6f53ade754bc4d862d71534073d628924fd4a04f"
---

# Job, ticket e polling

Ogni comando del piano macchina viene eseguito sulla macchina come job. Una connessione interrotta non ferma mai il lavoro, e qualsiasi client può riprendere il job tramite il suo id. Per il modello di esecuzione, vedi [Proxy ed executor](/it/docs/proxy-and-executor).

## Finestra di aggancio

L'executor trasmette in streaming gli eventi di un job per un massimo di 20 secondi, con un heartbeat ogni 10 secondi quando non succede nulla.

- Un job che termina entro la finestra restituisce il proprio risultato nella stessa richiesta.
- Un job più lungo restituisce `state: running` con l'id del job, dopo una riga che indica la macchina ed eventuali job sovrapposti.

Il client poi richiede gli eventi successivi all'ultima riga vista, aumentando l'attesa tra una risposta vuota e l'altra, e può annullare il job. Entrambe le chiamate applicano la stessa policy del comando che lo ha avviato.

## Gestire i job dalla CLI

Ogni invocazione scrive un ticket nella directory di configurazione della CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` termina con il codice di uscita del job. Se il job è riuscito ma un passaggio successivo è fallito o è ancora in sospeso, il comando termina con 1. Ctrl-C durante un follow si scollega senza annullare.

## Passaggi successivi

Il lavoro che segue un job, come registrare un risultato nella configurazione o stampare un elenco, è un **passaggio** (step) registrato sul ticket e sulla macchina. Un passaggio viene eseguito una sola volta, nel punto in cui si vede per primo la fine del job: il comando stesso, `rdc job wait`, l'avviso stampato dal comando successivo, oppure il polling dell'executor.

- Un passaggio di successo viene eseguito solo se il job è riuscito. Un passaggio di errore, come un rollback, viene eseguito solo se è fallito o è stato annullato.
- Un job che termina entro la finestra di aggancio completa i propri passaggi anche se il client si è disconnesso.
- Un passaggio viene eseguito solo per la configurazione che ha avviato il job. Qualsiasi altra configurazione mostra `N steps pending for config <name>`.
- L'avviso del comando successivo esegue i passaggi in sospeso per un massimo di 20 secondi, solo nelle esecuzioni testuali interattive. Con `-o json`, `-q` o MCP non esegue nulla e stampa su stderr `steps pending: rdc job wait <id>`.
- Un passaggio che viene eseguito dopo la fine del suo comando non fa nulla se ciò a cui era destinato nel frattempo è cambiato. Prima di eliminare qualcosa definitivamente, chiede a una persona davanti a un terminale; quando nessuna persona può rispondere, non lo elimina e indica il comando da eseguire.
- Mentre i passaggi attendono, il servizio continua a funzionare, ma risultano ritardati i nomi DNS, la sincronizzazione dei certificati, l'elenco degli URL dopo `repo up`, le pianificazioni di backup di un fork, una migrazione o un ripristino, e il record di base per il push successivo. `rdc job list` mostra `steps pending`.

## Job sovrapposti

Un avvio che si sovrappone a un job attivo sullo stesso repository o sulla stessa macchina stampa un avviso con il comando che vi si aggancia. Quando la policy di sovrapposizione rifiuta l'avvio, il comando termina con 15 (`BUSY`) e il rifiuto elenca i job sovrapposti.

## Comandi che non sono job

Non vengono eseguiti come job i comandi interattivi (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), i trasferimenti lato client (`repo sync upload`, `download` e `status`, `backup upload` e `download`), i comandi `job`, `serve`, `cluster kubeconfig` e `machine access push`. Le fasi OpenTofu locali di `machine provision` e `deprovision` girano sul client. Ogni altro comando del piano macchina è un job.

## Conservazione

| Job | Conservato per |
|---|---|
| Job di sola lettura terminato | 1 ora |
| Qualsiasi altro job terminato | 7 giorni |
| Job con un passaggio non reclamato | 7 giorni |
| Job in esecuzione | Mai eliminato |

Lo spool contiene al massimo 2000 job terminati e 256 MiB, dal più vecchio, saltando i job con passaggi non reclamati. La pulizia viene eseguita quando un job si avvia, al massimo una volta all'ora.

## Correlati

- [Proxy ed executor](/it/docs/proxy-and-executor)
- [Console web](/it/docs/web-console)
- [Accesso e pass delle macchine](/it/docs/proxy-and-executor-access)
