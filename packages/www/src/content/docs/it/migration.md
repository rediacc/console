---
title: "Guida alla migrazione"
description: "Sposta un progetto esistente, con i suoi file, servizi Docker e database, in un repository Rediacc cifrato."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: it
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Guida alla migrazione

Un progetto esistente, su un server tradizionale o su una macchina di sviluppo, passa in un repository cifrato in sei passaggi: creare il repository, caricare i file, correggere la proprietà, aggiungere un Rediaccfile, adattare il file compose e avviare i servizi. Come prerequisiti servono la [CLI rdc](/it/docs/installation) installata e una macchina che ha completato la [configurazione della macchina](/it/docs/setup).

## 1. Creare un repository

Dimensionalo per il progetto più le immagini Docker e i dati dei container.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Un repository fermo si può ingrandire con `rdc repo resize`, e uno in esecuzione con `rdc repo expand`.

## 2. Caricare i file

Monta il repository senza avviare i servizi, mostra l'anteprima del trasferimento, poi carica.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Le sincronizzazioni successive che devono coincidere esattamente con la directory locale aggiungono `--mirror`, che elimina i file remoti non presenti in locale. Eseguila prima con `--dry-run`. Altre opzioni sono in [Strumenti](/it/docs/tools).

## 3. Correggere la proprietà dei file

Ogni file caricato porta la proprietà dell'utente locale. I file del repository hanno un unico proprietario comune, così VS Code, terminali e strumenti hanno tutti lo stesso accesso. Questo comando lo applica:

```bash
rdc repo admin ownership my-project
```

Quando esistono container Docker, il comando individua le loro directory di dati scrivibili e le salta, perché servizi come MariaDB o Nextcloud sono proprietari dei propri file con i propri utenti.

- Eseguilo dopo il caricamento.
- Eseguilo di nuovo dopo il primo `repo up` quando le directory di dati vanno escluse. Prima che i container siano stati eseguiti non viene escluso nulla, e i container ricreano i propri dati al primo avvio.
- `--uid <uid>` seleziona un proprietario diverso per i file legacy. Per i nuovi repository mantieni il valore predefinito.

## 4. Aggiungere un Rediaccfile

Il `Rediaccfile` nella radice del progetto definisce come i servizi si avviano e si fermano.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Usa `renet compose --`, mai `docker compose` o `sudo docker`. Il wrapper aggiunge la rete host, gli indirizzi per servizio e il rilevamento dei servizi su cui si basano i repository, e un semplice `docker compose` viene rifiutato in fase di convalida. Anche `sudo` elimina `DOCKER_HOST`, il che manda i container al daemon di sistema. Per i dettagli del ciclo di vita vedi [Servizi](/it/docs/services).

## 5. Adattare il file compose

Rimuovi le mappature `ports:` e `network_mode`, e collega i servizi tramite il nome. Per i dettagli e un esempio prima e dopo vedi [Migrare i file Compose](/it/docs/migration-compose).

## 6. Avviare i servizi

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` monta il repository, avvia il suo daemon Docker ed esegue `up()` dai Rediaccfile. Per avviare i servizi automaticamente dopo un riavvio del server, esegui `rdc repo admin autostart enable my-project`, che memorizza una chiave sul server così chiunque abbia i privilegi di root può montare il repository. Vedi [Servizi](/it/docs/services-autostart).

## Database e dipendenze

Per i progetti con un database, come WordPress con MariaDB o un'API con Redis, carica i file, esegui `repo up` in modo che i container creino le proprie directory di dati, poi esegui la correzione della proprietà. Salta `node_modules` nel caricamento e installa le dipendenze in `up()`.

## Risoluzione dei problemi

| Sintomo | Soluzione |
|---------|-----|
| Permesso negato dopo il caricamento | Esegui `rdc repo admin ownership my-project` |
| Un container ha smesso di funzionare dopo la correzione della proprietà | Fermalo con `rdc repo down`, elimina la directory di dati di quel container ed esegui `rdc repo up`; il container la ricrea |
| Un container non si avvia | Leggi `rdc repo logs my-project -c <container>` e verifica che il servizio sia stato avviato con `renet compose` |

## Correlati

- [Migrare i file Compose](/it/docs/migration-compose)
- [Servizi](/it/docs/services)
- [Regole di Rediacc](/it/docs/rules-of-rediacc)
- [Backup e ripristino](/it/docs/backup-restore)
