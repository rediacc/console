---
title: "nginx2root e le RCE di PHP: aggiornare un server di produzione in una sera, partendo da un fork"
description: "Due release di sicurezza critiche in due giorni. Su 43 container, 6 erano davvero esposti. L'aggiornamento rischioso è stato provato su una copia con dati reali, e la produzione è stata aggiornata la sera stessa."
author: Rediacc
publishedDate: 2026-11-20
updatedDate: 2026-12-17
category: case-study
tags:
  - security
  - cve
  - nginx
  - php
  - case-study
featured: true
language: it
audience: "Team che gestiscono le proprie applicazioni web e devono applicare patch in fretta quando arriva una CVE critica"
readerProblem: "Un avviso critico trasforma ogni container in un'emergenza, e l'aggiornamento più rischioso va testato su dati che nessuno può permettersi di rompere."
benefit: "Applica prima le patch ai container davvero esposti, e prova l'aggiornamento rischioso su una copia completa della produzione prima che la produzione cambi."
proofSource:
  - packages/www/src/content/blog/en/patching-nginx2root-and-php-fork-first.md
  - packages/www/src/content/docs/en/repositories-storage.md
  - packages/www/src/content/docs/en/tutorial-forking.mdx
sourceHash: "36e9d58066f15650"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **In breve.** Quando nginx e PHP hanno rilasciato correzioni critiche nella stessa settimana, un team che gestisce le proprie applicazioni web si è trovato davanti un elenco di 43 container e una sola serata. Separare i container vulnerabili da quelli esposti ha ridotto l'emergenza a 6 container, l'aggiornamento più rischioso è stato provato prima su una copia completa della produzione, e tutto è stato aggiornato la notte stessa senza perdita di dati.
>
> - **43 container** controllati in pochi minuti chiedendo a ciascuno che cosa esegue.
> - **13** eseguivano una versione vecchia. Solo **6** erano raggiungibili da un attaccante.
> - L'aggiornamento più rischioso, otto release di migrazioni del database, è stato eseguito prima su una **copia con dati reali**.
> - Un disco che si è riempito durante un download è stato ingrandito a caldo in **3,9 secondi**, con l'app che continuava a servire.

## Il problema

Il 18 novembre nginx ha rilasciato le correzioni per **nginx2root** (CVE-2026-123007 e altri quattro bug di esecuzione di codice remoto correlati). Il bug principale sta nel controllo di flusso di HTTP/2, ha un punteggio di 9,2 secondo CVSS 4.0 e colpisce nginx dalla 1.9.5 alla 1.31.8 con HTTP/2 attivo. Gli altri richiedono HTTP/3 dietro un proxy, il proxy di posta o il resolver usato con `mirror`. Una proof of concept pubblica è comparsa lo stesso giorno.

Il 19 novembre PHP ha rilasciato le versioni 8.5.13, 8.4.28, 8.3.37 e 8.2.36. I bug peggiori, nella gestione delle sessioni e nella cache dei fusi orari, possono portare all'esecuzione di codice. Un secondo gruppo riguarda solo PHP-FPM.

Due avvisi in due giorni su un server con molte app sono una trappola nota. Ogni container con nginx o PHP sembra un'emergenza, e l'aggiornamento più rischioso è proprio quello per cui c'è meno tempo per i test.

## Cosa cambia

- **Smistamento per esposizione, non per versione.** Vulnerabile significa che il codice contiene il bug. Esposto significa che un attaccante può raggiungerlo. Solo i container esposti sono il lavoro di stasera.
- **Una prova generale su dati reali.** Un fork è una copia completa di un'app con i suoi dati, creata in pochi secondi e isolata dalla produzione. Un aggiornamento rischioso gira prima lì; la produzione vede solo passaggi che hanno già funzionato.
- **Un punto di rollback prima di ogni modifica.** Un fork fatto subito prima dell'aggiornamento è la via del ritorno se l'aggiornamento va male.

## Come si presenta

### 1. Chiedi a ogni container che cosa esegue

I tag delle immagini non dicono quale PHP c'è dentro, e un pacchetto di distribuzione può riportare la stessa versione di nginx prima e dopo una correzione di sicurezza. Così abbiamo interrogato direttamente ogni container in esecuzione, un repository alla volta:

```bash
rdc term connect orders -c 'for c in $(docker ps --format "{{.Names}}"); do
  echo "$c: $(docker exec "$c" sh -c "nginx -v 2>&1; php -v 2>/dev/null | head -1")"
done'
```

![Imbuto di smistamento: 43 container, 13 con nginx o PHP, 13 su una versione vecchia, 6 esposti](/img/blog-cve-triage-funnel.svg)

13 container contenevano nginx o PHP, e tutti e 13 erano più vecchi della correzione. Sembravano 13 emergenze.

### 2. Separa i vulnerabili dagli esposti

![Percorso del traffico: i visitatori usano HTTPS e HTTP/2 verso il reverse proxy, che inoltra HTTP/1.1 in chiaro a ogni app](/img/blog-cve-traffic-path.svg)

Il reverse proxy davanti alle app termina TLS e HTTP/2 e parla con ogni app in semplice HTTP/1.1. Le configurazioni di nginx dentro le app non avevano HTTP/2, né HTTP/3, né `mirror`, né il proxy di posta, quindi nginx2root non aveva alcuna via d'ingresso. Quei container sono passati a "patch entro la settimana".

I bug di PHP viaggiano dentro normali richieste web. Tre applicazioni web pubbliche eseguivano PHP come modulo di Apache, erano esposte su internet ed erano indietro di una patch release. I loro 6 container sono stati i primi. Poiché nessuna usava PHP-FPM, i bug specifici di FPM non si applicavano.

### 3. Trova la correzione ufficiale

Gli articoli sul web non erano d'accordo su quali immagini fossero corrette. Il registry chiude la questione: le immagini ufficiali basate su PHP registrano `PHP_VERSION` nella configurazione dell'immagine, che si può leggere senza scaricare l'immagine. Per una correzione distribuita come pacchetto della distribuzione, la build del pacchetto dentro l'immagine è l'unica risposta affidabile (`dpkg-query -W nginx`), perché la stringa di versione non cambia.

### 4. Prova l'aggiornamento rischioso su un fork

Le piccole patch release erano a basso rischio. Un'app, il sistema `accounting`, richiedeva un salto di otto release con migrazioni del database su dati finanziari reali. Quella ha avuto la sua prova generale:

![Rollout partendo dal fork: punto di rollback, fork di test, aggiornamento e verifica, poi produzione](/img/blog-cve-fork-first-rollout.svg)

```bash
rdc repo fork accounting --tag cve-test
rdc repo up accounting:cve-test --no-start   # mount only, start nothing yet
```

Prima di avviare il fork, nel file compose sono stati disattivati il suo scheduler e le code dei job, così una copia di dati reali non poteva inviare email vere a clienti veri. Poi il fork ha eseguito l'aggiornamento completo: le migrazioni sono terminate senza errori, l'endpoint di salute ha risposto e la pagina di login si è caricata sull'URL del fork. La nuova immagine si è rivelata anche portatrice del pacchetto nginx corretto, l'unica domanda a cui le note di rilascio non sapevano rispondere.

Se l'immagine avesse contenuto ancora il vecchio pacchetto, il piano era eliminare il fork e aspettare la build successiva, senza mai riavviare la produzione per un aggiornamento che non correggeva nulla.

### 5. La produzione, un'app alla volta

Ogni app ha seguito la stessa routine: fork come punto di rollback, tag corretto fissato alla versione esatta, pull, deploy con `rdc repo up <app> -y`, esecuzione del passaggio di aggiornamento specifico dell'app, poi verifica dall'interno (versioni, migrazioni) e dall'esterno (l'URL pubblico).

Quando il download di un'immagine è fallito con `no space left on device`, il repository è stato ingrandito con l'app che continuava a servire:

```bash
rdc repo expand website --size 12G
# Repository expanded (3.9s)
```

## Prove

Misurato sul nostro server di produzione il 20 novembre:

| Misura | Risultato |
|---|---|
| Container controllati | 43 |
| Con una versione vecchia di nginx o PHP | 13 |
| Effettivamente esposti | 6 |
| App aggiornate quella sera | 4 |
| Tempo prima che i container di ogni app tornassero attivi | da 6 a 66 s |
| Ingrandimento a caldo del repository, da 8 GB a 12 GB | 3,9 s |
| Container in esecuzione senza controlli di salute falliti dopo l'intervento | 43 su 43 |

L'intero intervento, dalla lettura degli avvisi all'ultima verifica, è stato condotto da un agente IA (Claude Code) che lavorava tramite `rdc`, con l'accesso alla produzione concesso dall'operatore prima dell'inizio della sessione. L'agente ha sperimentato sulle copie; la produzione ha visto solo passaggi che avevano già funzionato.

## Limiti

- **I punti di rollback non sono mai stati testati.** Ogni aggiornamento ha funzionato, quindi i fork fatti prima di ogni modifica non sono mai stati ripristinati. Un rollback mai provato è un piano, non una garanzia.
- **Le copie delle app in esecuzione sono crash-consistent.** Un fork fatto mentre un'app gira contiene lo stesso stato che si avrebbe dopo un'interruzione di corrente. I database si riprendono, ma uno spegnimento pulito prima del fork dà una copia più pulita.
- **Un fork mette alla prova il software, non il kernel.** I fork condividono il kernel dell'host, quindi un aggiornamento del kernel o del sistema operativo non si può testare in questo modo.
- **Lo smistamento dipende dal percorso di rete.** Il verdetto "non esposto" ha retto perché HTTP/2 si fermava al proxy. Una configurazione diversa richiede una verifica a parte.
- **I tag mobili nascondono immagini vecchie.** `docker compose up -d` non scarica un'immagine che ha già, quindi un tag mobile può puntare alla correzione mentre il server tiene quella vecchia. Fissare i tag alla versione esatta rende visibile la versione in esecuzione.

## Prossimo passo

La routine che parte dal fork comincia con il [tutorial sul fork](/it/docs/tutorial-forking): un fork, un aggiornamento, un confronto.
