---
title: "Riferimento del server: comandi"
description: "I comandi renet per repository, compose, daemon, proxy, stato, checkpoint e manutenzione su un server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: it
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Riferimento del server: comandi

`renet` è il binario lato server e richiede root (`sudo`). Per la maggior parte delle attività esiste un equivalente `rdc` che gestisce credenziali e risoluzione della macchina, ed è da preferire da una workstation. Esegui `renet <command> --help` per ogni flag. Per struttura e flussi di lavoro, vedi [Riferimento del server](/it/docs/server-reference).

## Repository

| Attività | Comando |
|---|---|
| Elencare | `renet repository list` |
| Dettagli | `renet repository status --name {uuid}` |
| Creare | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Avviare (mount, poi `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Fermare (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Fork (istantaneo, copy-on-write) | `renet repository fork --name {uuid} --tag {tag}` |
| Ingrandire mentre è in esecuzione | `renet repository expand --name {uuid} --size 4G` |
| Eliminare con tutti i dati | `renet repository delete --name {uuid} --network-id {id}` |

## Compose e Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Esegui compose dalla directory che contiene `docker-compose.yml`.

## Stato

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemon

Ogni repository ha il proprio daemon Docker:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Proxy

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

Le route derivano dalle etichette dei container. Vedi [Networking](/it/docs/networking).

## Checkpoint

Un checkpoint salva lo stato dei container in esecuzione (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Backup

Usa `rdc backup snapshot` e `rdc repo push` o `rdc repo pull` al posto dei comandi `renet backup`, perché gestiscono credenziali e risoluzione della macchina. Vedi [Backup e ripristino](/it/docs/backup-restore).

## Manutenzione

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Sandbox del filesystem

Le sessioni SSH in un repository girano dentro una sandbox del filesystem Landlock. `renet sandbox-exec --detect` riporta se il kernel la supporta.

## Hub

`renet hub` installa e gestisce gli ambienti per utente. Vedi [Hub](/it/docs/hub).

## Correlati

- [Riferimento del server](/it/docs/server-reference)
- [Riferimento del server: storage](/it/docs/server-reference-storage)
- [rdc vs renet](/it/docs/rdc-vs-renet)
