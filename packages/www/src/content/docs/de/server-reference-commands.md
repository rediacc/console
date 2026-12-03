---
title: "Server-Referenz: Befehle"
description: "Die renet-Befehle für Repositories, Compose, Daemons, Proxy, Status, Checkpoints und Wartung auf einem Server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: de
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Server-Referenz: Befehle

`renet` ist die serverseitige Binärdatei und braucht Root (`sudo`). Für die meisten Aufgaben gibt es ein `rdc`-Äquivalent, das Zugangsdaten und die Auflösung der Maschine übernimmt und von einer Workstation aus vorzuziehen ist. Führen Sie `renet <command> --help` für alle Flags aus. Aufbau und Workflows beschreibt die [Server-Referenz](/de/docs/server-reference).

## Repositories

| Aufgabe | Befehl |
|---|---|
| Auflisten | `renet repository list` |
| Details | `renet repository status --name {uuid}` |
| Anlegen | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Starten (einbinden, dann `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Stoppen (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Fork (sofort, Copy-on-Write) | `renet repository fork --name {uuid} --tag {tag}` |
| Im Betrieb vergrößern | `renet repository expand --name {uuid} --size 4G` |
| Mit allen Daten löschen | `renet repository delete --name {uuid} --network-id {id}` |

## Compose und Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Führen Sie Compose aus dem Verzeichnis aus, das die `docker-compose.yml` enthält.

## Status

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemons

Jedes Repository hat einen eigenen Docker-Daemon:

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

Routen stammen aus Container-Labels. Siehe [Netzwerk](/de/docs/networking).

## Checkpoints

Checkpoints sichern den Zustand laufender Container (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Backups

Nutzen Sie `rdc backup snapshot` und `rdc repo push` oder `rdc repo pull` statt der `renet backup`-Befehle, da sie Zugangsdaten und die Auflösung der Maschine übernehmen. Siehe [Backup & Wiederherstellung](/de/docs/backup-restore).

## Wartung

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Dateisystem-Sandbox

SSH-Sitzungen in ein Repository laufen in einer Landlock-Dateisystem-Sandbox. `renet sandbox-exec --detect` meldet, ob der Kernel sie unterstützt.

## Hub

`renet hub` installiert und verwaltet Umgebungen pro Benutzer. Siehe [Hub](/de/docs/hub).

## Verwandte Themen

- [Server-Referenz](/de/docs/server-reference)
- [Server-Referenz: Speicher](/de/docs/server-reference-storage)
- [rdc vs renet](/de/docs/rdc-vs-renet)
