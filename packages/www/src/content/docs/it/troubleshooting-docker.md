---
title: "Risoluzione dei problemi: Docker"
description: "Correggi container sul daemon Docker sbagliato, container senza rete e un daemon del repository che fallisce dopo un aggiornamento dell'agente Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: it
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Risoluzione dei problemi: Docker

Ogni repository esegue il proprio daemon Docker, isolato dall'host e dagli altri repository. La maggior parte delle sorprese con Docker nasce dal parlare con il daemon sbagliato o da questo isolamento.

## I comandi Docker usano il daemon sbagliato

Ogni repository ha il proprio daemon Docker. Esegui i comandi Docker attraverso la shell del repository, che seleziona il daemon giusto:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Un container che compare sul Docker proprio dell'host di solito deriva da `sudo docker` in un Rediaccfile. `sudo` elimina l'ambiente che seleziona il daemon del repository, e Rediacc blocca la chiamata. Rimuovi `sudo`: le funzioni del Rediaccfile girano già con i privilegi che servono.

## Nessuna rete dentro `docker run`

Un container avviato con un semplice `docker run` dentro una shell del repository non ha una rete instradabile, quindi `apt update`, `pip install` e `curl` falliscono sul DNS. È voluto: i repository sono isolati tra loro, e i servizi avviati con `renet compose` ricevono indirizzi propri. Per un container usa e getta, aggiungi `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Per i servizi di produzione, usa un Rediaccfile ([Servizi](/it/docs/services)).

## Il daemon fallisce dopo un aggiornamento dell'agente Rediacc

La configurazione Docker del repository viene ricostruita a ogni avvio, quindi non serve alcuna migrazione. Riavvia i daemon dei repository sulla versione installata, un repository alla volta. Questo riavvia i container di ciascun repository:

```bash
rdc machine restart-services server-1 --include-docker
```

Se un repository continua a fallire, fermalo e riavvialo, poi leggi i risultati della macchina:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Correlati

- [Risoluzione dei problemi](/it/docs/troubleshooting)
- [Servizi](/it/docs/services)
