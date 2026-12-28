---
title: Quick Start
description: Installa rdc, aggiungi un server ed esegui un servizio containerizzato in un repository cifrato.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: it
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Quick Start

Rediacc esegue ambienti container cifrati e isolati su server di proprietà del cliente. Un repository è un unico file cifrato su disco; una volta montato, diventa una cartella con un proprio daemon Docker e i propri dati applicativi. Questa pagina va da una workstation appena preparata a un servizio in esecuzione e a un suo fork.

Sono coinvolti due strumenti. `rdc` è la CLI sulla workstation. L'agente Rediacc gira sul server ed è installato da `rdc machine setup`, quindi sul server non si installa nulla a mano.

## Installare la CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` controlla la toolchain e la chiave SSH. Windows, gestori di pacchetti e Docker sono trattati in [Installazione](/it/docs/installation); i requisiti del server sono in [Requisiti](/it/docs/requirements).

## Dare a rdc una chiave SSH

Il server deve fidarsi della chiave pubblica della workstation.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Aggiungere e configurare il server

Se hai un account, esegui `rdc auth login` e poi [`rdc vault enable`](/it/docs/config-storage-sync) prima di aggiungere un server. Da quel momento il portale dell'account elenca i server e le app di questo computer.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

La configurazione analizza le chiavi host, installa l'agente Rediacc e crea il datastore cifrato. Le opzioni sono in [Configurazione della macchina](/it/docs/setup).

## Creare e avviare un repository

1. Crea un repository da 2 GB. Viene montato e il suo daemon Docker si avvia:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Elenca i template e applicane uno. Un repository ha bisogno di un `docker-compose.yml` e di un `Rediaccfile` prima che qualsiasi cosa possa partire:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Avvia i servizi, poi controlla lo stato:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` monta il repository quando serve.

## Lavorare dentro il repository

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code e il terminale si aprono dentro la sandbox del repository, dove `docker ps` elenca solo i container di questo repository. Il tunnel inoltra la porta di un container a `localhost`. Il trasferimento dei file e altre opzioni sono in [Strumenti](/it/docs/tools).

## Creare il fork del repository

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Un fork è una copia isolata che condivide con l'originale i dati non modificati, quindi è pronta in pochi secondi per quanto grande sia il repository. È un posto sicuro per provare una migrazione o un aggiornamento. Eliminare il fork lascia intatto l'originale.

## Backup e spostamento

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Gli snapshot vanno nel chunk store e richiedono un server account e un repository con licenza. `repo push` copia un repository su un'altra macchina. Vedi [Backup e ripristino](/it/docs/backup-restore) per pianificazioni, retention e ripristini.

## Correlati

- [Repository](/it/docs/repositories) per ridimensionamento, fork e promozione
- [Servizi](/it/docs/services) per il Rediaccfile
- [Networking](/it/docs/networking) per domini e TLS
- [Architettura](/it/docs/architecture) per il modello di isolamento
- [Guida alla migrazione](/it/docs/migration) per portare un progetto esistente
- [Regole di Rediacc](/it/docs/rules-of-rediacc) prima del primo deploy in produzione
- [Risoluzione dei problemi](/it/docs/troubleshooting)
