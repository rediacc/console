---
title: "Configurazione dell'Hub"
description: "Configura gli ambienti dell'Hub con le etichette: route, template di container, Docker per utente, limiti, hook, timeout di inattività e modalità effimera."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: it
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Configurazione dell'Hub

Tutto il comportamento dell'Hub si imposta con le etichette sul servizio Hub. Vanno in `hub/.env` i segreti, mai nelle etichette. Per l'installazione, vedi [Hub](/it/docs/hub).

## Route

`rediacc.hub.route.<prefix>=<port>` associa `<prefix>.<domain>` a una porta del container dell'utente.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Ogni prefisso richiede anche un router Traefik che punti alla porta dell'Hub.

## Template del container

| Etichetta | Significato | Predefinito |
|---|---|---|
| `rediacc.hub.image` | Immagine del container | Flag `--container-image` |
| `rediacc.hub.command` | Comando di avvio, compatibile con `bash -c` | nessuno |
| `rediacc.hub.user` | Utente del container, meglio non root | `vscode` |
| `rediacc.hub.workspace` | Punto di mount del workspace | `/workspace` |
| `rediacc.hub.shm_size` | Memoria condivisa in byte | 1 GB |
| `rediacc.hub.docker` | `per-user` assegna a ogni utente un daemon Docker dedicato | nessuno |

Il comando può usare `__SERVICE_IP__` (o `${SERVICE_IP}`) per l'indirizzo proprio del container. La forma con `__` evita l'espansione prematura da parte di compose.

## Docker per utente

Con `rediacc.hub.docker=per-user`, ogni utente ottiene un `dockerd` dedicato, disponibile come `/var/run/docker.sock` nel proprio container. Gli utenti eseguono `docker build` e `docker run` senza container privilegiati né Docker-in-Docker, e non vedono i container o le immagini degli altri utenti. La data-root persiste tra le sessioni, quindi le immagini in cache ci sono ancora dopo un timeout di inattività.

## Limiti

| Etichetta | Esempio | Si applica a |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 core) | Il container e il daemon dell'utente |
| `rediacc.hub.limits.memory` | `8G` | Il container e il daemon dell'utente |

## Più template

Gli utenti scelgono un template all'accesso con `https://code.example.com/_hub/login?template=python`. Cambiare il template a un accesso successivo ricostruisce il container. Ogni template si definisce con `rediacc.hub.templates.<name>.<field>`, dove i campi sono `image`, `command` e `user`. `rediacc.hub.template` indica quello predefinito.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Le etichette semplici `rediacc.hub.image` e `rediacc.hub.command` definiscono il template predefinito implicito.

## Hook del ciclo di vita

Gli hook vengono eseguiti nel container con l'utente del container.

| Etichetta | Viene eseguito |
|---|---|
| `rediacc.hub.hook.on_create` | Dopo la creazione di un container, anche dopo un timeout di inattività |
| `rediacc.hub.hook.checkpoint.pre_dump` | Non viene chiamato in questa versione |
| `rediacc.hub.hook.checkpoint.post_restore` | Non viene chiamato in questa versione |

## Timeout di inattività

Quando un container è inattivo da più di `--idle-timeout`, l'Hub lo rimuove e ferma il daemon dell'utente. Il workspace e la cartella home restano, tranne in modalità effimera. La visita successiva crea un nuovo container. I file nel workspace e nella cartella home ci sono. I programmi in esecuzione, le sessioni di terminale e tutto ciò che è stato installato altrove nel container non ci sono più. `--idle-timeout=0` mantiene i container in esecuzione a tempo indefinito.

`--checkpoint` e l'etichetta `rediacc.hub.checkpoint` non hanno alcun effetto in questa versione.

## Modalità effimera

`rediacc.hub.mode=ephemeral` offre un ambiente pulito con ogni nuovo container, per demo, formazione o CI. Il workspace risiede in RAM, non c'è una cartella home duratura e tutti i file spariscono con il container. La modalità predefinita, `persistent`, conserva il workspace e la cartella home.

## Correlati

- [Hub](/it/docs/hub)
- [OAuth dell'Hub](/it/docs/hub-oauth)
- [Operazioni dell'Hub](/it/docs/hub-operations)
