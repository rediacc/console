---
title: "Checkpoint e cronologia"
description: "Cosa salva un checkpoint, come leggere la cronologia e le modifiche, come tornare indietro su una nuova copia e quanto costa ogni checkpoint nel tuo piano."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: it
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Checkpoint e cronologia

Un **checkpoint** è uno stato salvato di un intero repository: l'applicazione, il suo database e i suoi file, insieme. `rdc repo commit` ne crea uno in un istante a qualsiasi dimensione del repository, perché un checkpoint condivide con la copia di lavoro tutti i dati non modificati. I checkpoint danno a un operatore, o a un agente IA che lavora per lui, una cronologia da consultare, un modo per vedere cosa è cambiato e un modo sicuro per tornare indietro.

## Cos'è un checkpoint

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

La copia di lavoro deve essere montata e può essere in esecuzione. Il checkpoint registra un messaggio, un autore, l'ora e il checkpoint genitore, così i checkpoint formano una cronologia. La copia di lavoro prosegue invariata. Il comando stampa il GUID del checkpoint e annota nella configurazione locale dove si trova.

Un checkpoint è di sola lettura. Non può essere montato né avviato, e nulla può modificarlo in seguito: è proprio questo a renderlo un punto affidabile a cui tornare. Per eseguirne o modificarne uno, fanne il checkout in una nuova copia (vedi [Tornare indietro](#go-back)).

## Coerente rispetto ai crash

Un checkpoint di un'applicazione in esecuzione è crash-consistent: contiene ciò che un'improvvisa interruzione di corrente lascerebbe su disco. I database con journal o write-ahead log (PostgreSQL, MySQL, SQLite e la maggior parte degli altri) si ripristinano da quello stato al successivo avvio, come farebbero dopo un'interruzione di corrente. Le scritture ancora nella memoria dell'applicazione non sono nel checkpoint. Per uno stato del tutto quieto, ferma l'applicazione con `rdc repo down` prima del commit.

## Leggere la cronologia

```bash
rdc repo log my-app:work
```

`log` elenca i checkpoint alle spalle di una copia di lavoro, dal più recente, con messaggio, autore e ora di ciascuno. Legge solo i record della cronologia, quindi non sblocca nulla e resta veloce per quanti checkpoint ci siano.

## Vedere cosa è cambiato

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` elenca i file aggiunti, modificati, eliminati o rinominati tra due stati correlati, come un checkpoint e la copia di lavoro, oppure due checkpoint. Funziona senza leggere i dati del repository, quindi il suo costo dipende dalla dimensione della modifica e non da quella del repository. `--content <path>` mostra un diff riga per riga di un singolo file di testo. Vedi [rdc repo diff](/it/docs/repo-diff) per tutte le opzioni.

## Tornare indietro

Tornare indietro non sovrascrive mai nulla. `checkout` copia un checkpoint in una **nuova** copia scrivibile, e la copia di lavoro e ogni checkpoint restano com'erano:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Il primo argomento è il nome di un branch sulla copia di lavoro (vedi [Nomi dei branch](#branch-names)) oppure, senza `--from`, il GUID completo di un checkpoint, come lo stampano `rdc repo commit` e `rdc repo log`. Scritto come `<guid>@<machine>`, indica anche la macchina che conserva il checkpoint. Avvia la nuova copia, verificala, e poi conservala o eliminala. Quando deve sostituire la produzione, `rdc repo promote my-app:rollback-test` la rende il repository di produzione. Promote è distruttivo, perché sostituisce il contenuto della produzione, quindi modifica un repository grand e chiede sempre un'approvazione, un tocco della passkey quando la configurazione è nell'[Archivio di configurazione](/it/docs/config-storage).

## Merge

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Il merge è volutamente grossolano. Senza `--resolve`, la destinazione prende l'intero stato di origine. Con `--resolve ours` o `--resolve theirs`, i file modificati su un solo lato vengono da quel lato, e i file modificati su entrambi i lati vengono presi interi dal lato indicato dal flag. Non ci sono merge a livello di riga né marcatori di conflitto. Vedi [Merge e pulizia](/it/docs/repo-branching-merge).

## Pulizia

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nulla viene rimosso automaticamente: non esiste una policy di conservazione. Un checkpoint occupa disco solo per i dati modificati dopo di esso, ma questi si sommano, quindi lo storage cresce a ogni checkpoint finché non viene eseguito `gc`. `gc` elimina i checkpoint che non sono raggiunti da alcun nome di branch né da `HEAD`, e solo con `--apply`. Non tocca ciò che un promote ha sostituito, cioè le voci con il tag `pre-promote-`.

## Nomi dei branch

```bash
rdc repo branch my-app:work --branch before-migration
```

Il nome di un branch punta all'ultimo checkpoint di una copia di lavoro, così `checkout` può usarlo al posto di un GUID. I nomi dei branch, `HEAD` e il registro delle posizioni precedenti risiedono nella configurazione locale della CLI, non sulla macchina: la stessa separazione che git fa tra oggetti e riferimenti. Il push di un checkpoint su un'altra macchina invia il checkpoint, non i suoi nomi di branch.

## Per gli agenti IA

Il [server MCP](/it/docs/ai-agents-mcp) offre le stesse operazioni come strumenti: `repo_commit`, `repo_log`, `repo_diff` e `repo_checkout`. Un agente può creare un checkpoint prima di un passaggio rischioso, leggere cosa ha cambiato il suo lavoro e ripartire da un checkpoint su una nuova copia, senza toccare la produzione. La modifica di un repository di produzione resta rifiutata finché una persona non lo consente esplicitamente; vedi [Sicurezza degli agenti IA](/it/docs/ai-agents-safety).

## Quanto costa un checkpoint

Ogni checkpoint è un nuovo repository con la propria licenza, e lo stesso vale per ogni checkout.

- **Con un account** (account gratuito o piano a pagamento), ogni checkpoint e ogni checkout usa un setup di server dalla quota mensile del piano. I [limiti del piano](/it/docs/subscription-licensing) indicano i setup al mese. Un checkpoint usa esattamente un setup, e il successivo rinnovo della sua licenza non ne usa nessuno.
- **I checkpoint non contano nel limite dei repository.** Il limite conta solo i repository originali, quindi una lunga cronologia non porta mai un piano oltre il limite.
- **Senza account** (la Licenza gratuita), ogni checkpoint e ogni checkout usa una delle 3 licenze gratuite che una macchina può avere contemporaneamente, ciascuna valida per 48 ore.

Avere più checkpoint è uno dei motivi per passare a un piano a pagamento: la quota di setup più ampia copre checkpoint frequenti, per esempio uno prima di ogni esecuzione di un agente.

**Correlati:** [Branching in stile Git](/it/docs/repo-branching), [rdc repo diff](/it/docs/repo-diff), [Tutorial sul branching](/it/docs/tutorial-branching), [Sicurezza degli agenti IA](/it/docs/ai-agents-safety).
