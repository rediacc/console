---
title: "Server-Referenz: Befehle"
description: "Die rdc-Befehle für Repositories, Compose, Daemons, Proxy, Status, Checkpoints und Wartung auf einem Server sowie die wenigen Befehle, die auf dem Server selbst laufen."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: de
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# Server-Referenz: Befehle

Für jede Serveraufgabe gibt es einen `rdc`-Befehl, der von der Workstation aus läuft, die Zugangsdaten übernimmt und die Maschine auflöst. Einige wenige Befehle laufen auf dem Server selbst, in einem Rediaccfile oder in einer Root-Shell, die mit `rdc term connect` geöffnet wird. Führen Sie einen beliebigen Befehl mit `--help` aus, um alle Flags zu sehen. Workflows beschreibt die [Server-Referenz](/de/docs/server-reference).

## Repositories

| Aufgabe | Befehl |
|---|---|
| Auflisten | `rdc repo list -m server-1` |
| Details | `rdc repo status my-app` |
| Anlegen | `rdc repo create my-app -m server-1 --size 2G` |
| Starten (einbinden, dann `up()`) | `rdc repo up my-app` |
| Stoppen (`down()`) | `rdc repo down my-app` |
| Fork (in Sekunden bereit, unabhängig von der Größe) | `rdc repo fork my-app --tag {tag}` |
| Im Betrieb vergrößern | `rdc repo expand my-app --size 4G` |
| Mit allen Daten löschen | `rdc repo delete my-app` |

## Compose und Docker

In einem Rediaccfile starten und stoppen `up()` und `down()` die Dienste mit `renet compose`, einem Befehl des Rediacc-Agenten auf dem Server:

```bash
renet compose -- up -d
renet compose -- down
```

Von der Workstation aus lesen Sie Logs und führen Befehle in einem Container mit `rdc` aus:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Führen Sie Compose aus dem Verzeichnis aus, das die `docker-compose.yml` enthält.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemons

Jedes Repository hat einen eigenen Docker-Daemon, der mit dem Repository gestartet und gestoppt wird:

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

Auf dem Server melden `sudo renet proxy status`, `sudo renet proxy routes` und `sudo renet proxy health` den Proxy, seine Routen und deren Zustand. Routen stammen aus Container-Labels. Siehe [Netzwerk](/de/docs/networking).

## Checkpoints

Ein Checkpoint sichert den Zustand laufender Container, sodass ein Fork oder eine Wiederherstellung sie dort fortsetzen kann, wo sie waren. Erstellen Sie einen beim Forken:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Der Fork setzt die gesicherten Prozesse beim ersten `rdc repo up` fort. Das Speicherabbild wird nur dann zurückgespielt, wenn seit seiner Erstellung nichts auf dem Datenträger gelaufen ist. Andernfalls startet die App von ihrem Datenträger aus, und rdc meldet das. Siehe [Regeln für die Live-Migration](/de/docs/rules-of-rediacc-criu).

## Backups

Nutzen Sie `rdc backup snapshot` und `rdc repo push` oder `rdc repo pull`. Sie übernehmen Zugangsdaten und die Auflösung der Maschine. Siehe [Backup & Wiederherstellung](/de/docs/backup-restore).

## Wartung

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Dateisystem-Sandbox

Shell-Sitzungen, die mit `rdc term connect my-app` oder `rdc vscode connect my-app` in einem Repository geöffnet werden, sind auf die Dateien dieses Repositorys beschränkt. Der Server setzt diese Beschränkung durch, ohne dass etwas zu konfigurieren ist.

## Hub

`renet hub` installiert und verwaltet Umgebungen pro Benutzer auf dem Server. Siehe [Hub](/de/docs/hub).

## Verwandte Themen

- [Server-Referenz](/de/docs/server-reference)
- [Server-Referenz: Speicher](/de/docs/server-reference-storage)
- [Die CLI und der Server-Agent](/de/docs/cli-and-server-agent)
