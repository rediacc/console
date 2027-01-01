---
title: Dienste
description: >-
  Containerisierte Dienste mit einem Rediaccfile bereitstellen und verwalten: Start, Stopp,
  Massenoperationen und die Compose-Regeln, denen jeder Dienst folgt.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: de
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Dienste

Dienste sind die Container, die ein Repository ausführt. Ein **Rediaccfile**, ein Bash-Skript im Repository, legt fest, wie sie starten und stoppen, und `renet compose`, der Befehl des Rediacc-Agenten auf der Maschine, führt sie auf dem eigenen Docker-Daemon des Repositorys aus.

## Das Rediaccfile

Ein Rediaccfile heißt `Rediaccfile` oder `rediaccfile` und liegt in der Wurzel des Repositorys oder in einem Unterverzeichnis der ersten Ebene. Versteckte Verzeichnisse werden übersprungen. Die Datei wird per Source eingelesen, sodass ihre Funktionen eine Shell teilen und die exportierte Umgebung sehen.

| Funktion | Läuft, wenn | Bei einem Fehler |
|---|---|---|
| `up()` | Das Repository startet | Ein Fehler in der Wurzel stoppt alles. Ein Fehler in einem Unterverzeichnis wird protokolliert, und der Rest läuft weiter |
| `down()` | Das Repository stoppt | Nach bestem Bemühen: Jedes Rediaccfile wird versucht |
| `health()` | Ein Healthcheck läuft | Exit `0` ok, `1` Warnung, `2` Fehler, `75` wärmt noch auf |
| `repair()` | `rdc repo repair` | Behebt, was sein eigenes `health()` gemeldet hat |

Jede Funktion ist optional. Eine minimale Datei:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Nutzen Sie `renet compose --` statt `docker compose`: Es wendet Host-Netzwerk an, vergibt IPs und ergänzt die Labels, die der Proxy braucht, und ein einfaches `docker compose` wird abgelehnt. Nutzen Sie nicht `sudo docker`: `sudo` verwirft `DOCKER_HOST`, und Rediacc blockiert es.

### Reihenfolge und Aufbau

`up` führt zuerst die Wurzel aus, dann die Unterverzeichnisse von A bis Z. `down` führt die Unterverzeichnisse von Z bis A aus, dann die Wurzel. Unabhängige Dienstgruppen erhalten je ein Unterverzeichnis mit eigenem Rediaccfile und eigener Compose-Datei.

### Umgebung

| Variable | Beschreibung |
|---|---|
| `REDIACC_WORKING_DIR` | Mount-Pfad des Repositorys |
| `REDIACC_REPOSITORY` | Repository-GUID |
| `REDIACC_NETWORK_ID` | Kennung der isolierten Umgebung des Repositorys |
| `DOCKER_HOST` | Der eigene Docker-Daemon des Repositorys |
| `{SERVICE}_IP` | Adresse jedes Dienstes, etwa `POSTGRES_IP` |

Zustand, Reparatur, Timeouts und das Verhalten beim Herunterfahren stehen unter [Rediaccfile-Lifecycle](/de/docs/services-lifecycle).

## Starten und stoppen

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` bindet das Repository bei Bedarf ein, startet seinen Docker-Daemon, erzeugt die Dienstzuordnung aus den Compose-Dateien und führt `up()` in jedem Rediaccfile aus. Die Ausgabe listet dann die Proxy-Routen für jeden Dienst auf, und eigene Domains erscheinen als primäre URL.

| Flag | Gilt für | Beschreibung |
|---|---|---|
| `--no-start` | `up` | Einbinden und vorbereiten, ohne `up()` auszuführen |
| `--no-wait` | `up` | Zurückkehren, sobald Container starten. Healthchecks laufen im Hintergrund zu Ende |
| `--unmount` | `down` | Auch den Docker-Daemon stoppen und das Repository aushängen |
| `--skip-router-restart` | beide | Die Proxy-Routen nicht aktualisieren |

Nach `up()` wird jeder HTTP-Dienst geprüft, bis er Verbindungen annimmt, sodass die erste Anfrage kein 502 des Proxys trifft. Die Prüfung gibt nach 15 Sekunden auf, und `--no-wait` überspringt sie.

## Massenoperationen

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` stoppt auch die Forks. `up --all` startet Forks nur mit `--include-forks` und nennt jeden, den es auslässt, mit dem Befehl, der ihn startet.

| Flag | Beschreibung |
|---|---|
| `--include-forks` | Nur `up`: auch die Forks starten |
| `--dry-run` | Zeigen, was geschehen würde |
| `--parallel` | Nur `up`: Operationen parallel ausführen |
| `--concurrency <n>` | Nur `up`: maximale Zahl gleichzeitiger Operationen (Standard 3) |

## Secrets in Compose

Halten Sie echte Zugangsdaten aus Compose-Dateien und `.env`-Dateien im Repository heraus, weil Forks sie erben. [Repository-Secrets](/de/docs/repositories-secrets) werden zur Bereitstellungszeit eingespeist und nicht in Forks kopiert.

## Verwandte Themen

- [Rediaccfile-Lifecycle](/de/docs/services-lifecycle): Zustand, Reparatur, Timeouts
- [Privilegien und Capabilities](/de/docs/services-privileges)
- [Dienst-Netzwerk](/de/docs/services-networking)
- [Autostart beim Booten](/de/docs/services-autostart)
- [Netzwerk](/de/docs/networking) und [Die CLI und der Server-Agent](/de/docs/cli-and-server-agent)
