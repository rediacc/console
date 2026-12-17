---
title: "Configurazione dell'Hub"
description: "Configura gli ambienti dell'Hub con le etichette: route, template di container, Docker per utente, limiti, hook, checkpoint e modalità effimera."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: it
sourceHash: "9f048aa92252b14f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

Con `rediacc.hub.docker=per-user`, ogni utente ottiene un `dockerd` dedicato, disponibile come `/var/run/docker.sock` nel proprio container. Gli utenti eseguono `docker build` e `docker run` senza container privilegiati né Docker-in-Docker, e non vedono i container o le immagini degli altri utenti. La data-root persiste tra le sessioni, quindi le immagini in cache sopravvivono ai checkpoint di inattività.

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
| `rediacc.hub.hook.on_create` | Dopo la prima creazione del container |
| `rediacc.hub.hook.checkpoint.pre_dump` | Prima di un checkpoint, per fermare i processi che non si possono sottoporre a checkpoint (server X, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Dopo un ripristino, per riavviarli |

## Checkpoint e timeout di inattività

Avvia l'Hub con `--checkpoint` e un `--idle-timeout` diverso da zero. Allora i container inattivi vengono sottoposti a checkpoint e il daemon dell'utente si ferma. Il successivo accesso ripristina in pochi secondi file aperti, processi e sessioni di terminale. Dopo tre errori consecutivi di checkpoint per un utente, l'Hub ripiega sull'arresto e la ricreazione del container di quell'utente. `--idle-timeout=0` mantiene i container in esecuzione a tempo indefinito.

## Modalità effimera

`rediacc.hub.mode=ephemeral` offre un ambiente pulito a ogni accesso, per demo, formazione o CI. Il workspace risiede in RAM e il container viene rimosso all'arresto. La modalità predefinita, `persistent`, conserva il workspace.

## Correlati

- [Hub](/it/docs/hub)
- [OAuth dell'Hub](/it/docs/hub-oauth)
- [Operazioni dell'Hub](/it/docs/hub-operations)
