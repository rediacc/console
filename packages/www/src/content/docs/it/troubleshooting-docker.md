---
title: "Risoluzione dei problemi: Docker"
description: "Correggi container sul daemon Docker sbagliato, container senza rete e un daemon del repository che fallisce dopo un aggiornamento di renet."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: it
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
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

Un container avviato con un semplice `docker run` dentro una shell del repository non ha una rete instradabile, quindi `apt update`, `pip install` e `curl` falliscono sul DNS. È voluto: i repository sono isolati tra loro, e i servizi usano la rete host tramite `renet compose`. Per un container usa e getta, aggiungi `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Per i servizi di produzione, usa un Rediaccfile ([Servizi](/it/docs/services)).

## Il daemon fallisce dopo un aggiornamento di renet

La configurazione Docker del repository viene rigenerata a ogni avvio, quindi non serve alcuna migrazione. Riavvia il servizio del daemon sulla macchina e leggi il journal se continua a fallire:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

L'ID di rete compare in `rdc repo status my-app@server-1`.

## Correlati

- [Risoluzione dei problemi](/it/docs/troubleshooting)
- [Servizi](/it/docs/services)
