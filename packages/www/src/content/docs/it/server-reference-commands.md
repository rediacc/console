---
title: "Riferimento del server: comandi"
description: "I comandi rdc per repository, compose, daemon, proxy, stato, checkpoint e manutenzione su un server, e i pochi comandi eseguiti sul server stesso."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: it
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# Riferimento del server: comandi

Ogni attività sul server ha un comando `rdc` che si esegue dalla workstation, gestisce le credenziali e risolve la macchina. Alcuni comandi girano sul server stesso, dentro un Rediaccfile o in una shell root aperta con `rdc term connect`. Esegui qualsiasi comando con `--help` per ogni flag. Per i flussi di lavoro, vedi [Riferimento del server](/it/docs/server-reference).

## Repository

| Attività | Comando |
|---|---|
| Elencare | `rdc repo list -m server-1` |
| Dettagli | `rdc repo status my-app` |
| Creare | `rdc repo create my-app -m server-1 --size 2G` |
| Avviare (mount, poi `up()`) | `rdc repo up my-app` |
| Fermare (`down()`) | `rdc repo down my-app` |
| Fork (pronto in pochi secondi, qualunque sia la dimensione) | `rdc repo fork my-app --tag {tag}` |
| Ingrandire mentre è in esecuzione | `rdc repo expand my-app --size 4G` |
| Eliminare con tutti i dati | `rdc repo delete my-app` |

## Compose e Docker

Dentro un Rediaccfile, `up()` e `down()` avviano e fermano i servizi con `renet compose`, un comando dell'agente Rediacc sul server:

```bash
renet compose -- up -d
renet compose -- down
```

Dalla workstation, leggi i log ed esegui comandi in un container con `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Esegui compose dalla directory che contiene `docker-compose.yml`.

## Stato

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemon

Ogni repository ha il proprio daemon Docker, avviato e fermato insieme al repository:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Sul server, `sudo renet proxy status`, `sudo renet proxy routes` e `sudo renet proxy health` riportano lo stato del proxy, le sue route e la loro salute. Le route derivano dalle etichette dei container. Vedi [Networking](/it/docs/networking).

## Checkpoint

Un checkpoint salva lo stato dei container in esecuzione, così un fork o un ripristino può riprenderli da dove erano. Catturane uno durante il fork:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Il fork riprende i processi salvati al suo primo `rdc repo up`. L'immagine della memoria viene ricaricata solo se sul disco non è stato eseguito nulla da quando è stata acquisita. Altrimenti l'app si avvia dal suo disco, e rdc lo segnala. Vedi [Regole della migrazione live](/it/docs/rules-of-rediacc-criu).

## Backup

Usa `rdc backup snapshot` e `rdc repo push` o `rdc repo pull`. Gestiscono credenziali e risoluzione della macchina. Vedi [Backup e ripristino](/it/docs/backup-restore).

## Manutenzione

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox del filesystem

Le sessioni shell aperte in un repository, con `rdc term connect my-app` o `rdc vscode connect my-app`, sono confinate ai file di quel repository. Il confinamento viene applicato dal server, senza nulla da configurare.

## Hub

`renet hub` installa e gestisce gli ambienti per utente sul server. Vedi [Hub](/it/docs/hub).

## Correlati

- [Riferimento del server](/it/docs/server-reference)
- [Riferimento del server: storage](/it/docs/server-reference-storage)
- [La CLI e l'agente server](/it/docs/cli-and-server-agent)
