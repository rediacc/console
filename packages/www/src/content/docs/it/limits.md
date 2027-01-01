---
title: Limiti e quote
description: Riferimento per limiti, massimi e quote che si applicano a repository, servizi, rete e storage di Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: it
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limiti e quote

Questa pagina raccoglie i limiti che plasmano una distribuzione. Tre sono rigidi e non si muovono con l'hardware: 61 servizi per repository, un kernel Linux 6.1 come minimo e il limite di Let's Encrypt sui certificati per dominio. Tutto il resto è flessibile e cresce con la macchina. Nella [pagina dei prezzi](/it/pricing) trovi i numeri che dipendono dal piano (dimensione dei repository, utenti, repository, storage di backup ospitato).

## Servizi per repository

Un repository esegue fino a **61 servizi** contemporaneamente. Ogni servizio ottiene un proprio indirizzo IP privato, e il blocco di indirizzi di un repository contiene 61 posizioni. Raggiungere il limite segnala di solito un problema di architettura: sposta sidecar e agenti di monitoraggio in un repository separato, oppure riduci il numero di processi indipendenti.

## Repository e fork

Non esiste un tetto rigido ai repository per macchina. Decidono disco, RAM e CPU:

| Risorsa | Effetto |
|---|---|
| Disco | Ogni repository è cifrato e archiviato nel pool del datastore, e tutti i repository devono starci |
| RAM | Ogni repository in esecuzione avvia il proprio daemon Docker e i propri container |
| CPU | Le operazioni parallele di avvio, backup e fork aggiungono un carico temporaneo |

Macchine con 32 GB di RAM e 500 GB di storage eseguono di norma 100 repository o più. Anche per i fork non c'è alcun limite. Un fork condivide con l'origine i dati non modificati, ha indirizzi e daemon Docker propri, e usa disco solo per i dati scritti dopo la creazione.

## Dimensione di datastore e repository

Il datastore è un pool a dimensione fissa creato alla configurazione della macchina. Non cresce da solo.

- Il minimo consigliato è 50 GB, e il massimo è il disco.
- [Ingrandisci il pool](/it/docs/setup-datastore#grow-a-datastore) a mano. Quello creato dalla configurazione della macchina cresce mentre è in uso, uno locale aggiuntivo offline.
- Il pool richiede un **kernel Linux 6.1 o successivo**.

Ogni repository ha una dimensione massima impostata alla creazione, 10 GB per impostazione predefinita. Modificala a mano con `rdc repo resize`, oppure imposta una [policy di dimensione automatica](/it/docs/repositories-storage#automatic-size-policy) in modo che la macchina la faccia crescere online fino a un tetto esplicito. Crescono automaticamente solo i repository, mai il pool. Un repository occupa solo ciò che è stato scritto, e [`repo trim`](/it/docs/repositories-storage#reclaim-space-with-trim) restituisce lo spazio liberato al pool. Le quote possono sommarsi oltre il pool, quindi tieni d'occhio il [report sullo stato dello storage](/it/docs/monitoring#storage-health).

## CLI

| Limite | Valore |
|---|---|
| Comandi `rdc` simultanei per macchina | Illimitati; ognuno apre una propria connessione SSH |
| Avvii paralleli di repository (`repo up --all`) | 3 per impostazione predefinita, regolabili con `--concurrency` |
| Durata della sessione `rdc` | Nessun timeout |

## Correlati

- [Porte, route e certificati](/it/docs/limits-networking)
- [Limiti e quota dei backup](/it/docs/limits-backups)
- [Sistemi supportati e limiti dei checkpoint](/it/docs/limits-platform)
- [Requisiti](/it/docs/requirements)
