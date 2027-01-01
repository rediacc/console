---
title: "Guarda cosa ha cambiato un agente IA o un collega in un'app in esecuzione, prima di accettarlo"
description: "rdc repo diff elenca ogni file modificato da un fork, con la grammatica di git status, così una modifica a un'app in esecuzione passa da una revisione prima di arrivare in produzione."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: it
audience: "Team che lasciano lavorare agenti IA o colleghi su copie della produzione e devono rivedere il risultato prima che vada live"
readerProblem: "Dopo che un agente o un collega ha lavorato su una copia di un'app in esecuzione, nessuno sa dire con precisione quali file, impostazioni o dati sono cambiati."
benefit: "Un elenco di file in stile git con tutto ciò che un fork ha cambiato, a un costo che segue la dimensione della modifica, non quella dell'app."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **In breve.** I team che lasciano lavorare un agente IA o un collega su una copia della produzione si ritrovano alla fine con la stessa domanda: che cosa è cambiato, esattamente? `rdc repo diff` risponde con l'elenco di file che chi usa git sa già leggere (A, M, D, R), e il suo costo segue la modifica, quindi un'app da 1 GB e una da 100 GB con le stesse modifiche richiedono lo stesso tempo.

## Il problema

Il fork di un'app in esecuzione è il posto sicuro per una modifica rischiosa: un agente IA prova una correzione, un collega testa un aggiornamento, un ripristino viene eseguito per una verifica. La parte difficile arriva dopo. Prima che qualcosa torni in produzione, qualcuno deve sapere che cosa ha toccato quel lavoro.

Senza un diff le alternative sono scarse. Montare entrambe le copie e confrontare ogni file a mano, cosa che richiede sempre più tempo man mano che l'app cresce. Fidarsi del riepilogo dell'agente, che è un'affermazione, non una prova. Oppure saltare la revisione e promuovere, ed è così che una "piccola correzione" porta in produzione una configurazione modificata che nessuno ha visto.

## Cosa cambia

- **Un passaggio di revisione per l'infrastruttura in esecuzione.** Il fork è il branch; il diff è la revisione. L'insieme delle modifiche è visibile prima di essere accettato.
- **Un output familiare.** File aggiunti, modificati, eliminati e rinominati nella grammatica di `git status --short`, più dimensioni per file e diff testuali su richiesta.
- **Il costo segue la modifica.** Il comando confronta ciò che le due copie non condividono, quindi una piccola modifica su un'app grande resta veloce.
- **Sicuro da eseguire ovunque.** Il diff è in sola lettura e gira sulla macchina che ospita entrambe le copie.

Il [riferimento di repo diff](/it/docs/repo-diff) riporta tutte le opzioni.

## Come si presenta

Un agente ha fatto il fork dell'app `orders`, ha applicato una correzione nel fork e si è fermato. La revisione comincia con un solo comando:

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Per l'agente stesso, lo stesso risultato in JSON, così può riportare il proprio insieme di modifiche prima di chiedere l'approvazione:

```bash
rdc repo diff orders:fix-checkout -o json
```

Altre viste servono alla stessa revisione:

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Revisione dell'agente

Un agente che mostra il suo diff prima di promuovere è un agente che un team può avvicinare alla produzione. Il raggio d'impatto si può ispezionare, non è solo dichiarato. Chi revisiona legge l'elenco, apre i diff testuali che contano e approva oppure elimina il fork.

### Prova di ripristino

Lo stesso comando verifica un ripristino senza toccare la produzione. Ripristina un backup in una copia separata, poi confrontala con l'app live. L'elenco mostra se il ripristino ha riportato l'insieme di file atteso e che cosa è cambiato dopo il backup. Per una verifica pianificata che un backup si ripristini davvero, `rdc backup verify orders --restore-test` esegue l'intero giro ed elimina la copia ([verificare i backup](/it/docs/backup-restore-verify)).

## Prove

- **La dimensione non determina il tempo.** Il costo segue il numero di blocchi modificati, quindi un repository da 1 GB e uno da 100 GB con le stesse modifiche richiedono lo stesso tempo ([riferimento di repo diff](/it/docs/repo-diff)).
- **Un file in un repository da 1 GB.** L'output qui sopra viene da un'esecuzione reale su un repository di test da 1 GB (qui rinominato `orders`) con un solo file modificato. Il diff ha riportato esattamente quel file.
- **Preciso per impostazione predefinita.** Ogni file segnalato come modificato viene confermato confrontandone il contenuto sui due lati. `--fast` salta la conferma quando la velocità conta più di un raro falso positivo.

## Limiti

- **Solo copie imparentate.** I due lati devono avere un antenato comune, come un fork e il suo genitore. Due repository non imparentati non si possono confrontare, così come `git diff` tra storie non correlate ha poco senso.
- **Solo diff testuali.** `--content` mostra un diff unificato per i file di testo. I file binari riportano `Binary files differ`.
- **Le rinomine seguono l'identità del file.** Un file eliminato e ricreato con un nuovo nome appare come un'eliminazione e un'aggiunta, non come una rinomina.
- **Molte scritture lo rallentano.** Un filesystem che ha subito molte scritture casuali richiede più tempo per la scansione, secondi invece di millisecondi, anche quando sono cambiati pochi byte. Il tempo resta comunque indipendente dalla dimensione dell'app.

## Prossimo passo

Fai il fork di un'app, modifica un file ed esegui il diff, seguendo il [riferimento di repo diff](/it/docs/repo-diff).
