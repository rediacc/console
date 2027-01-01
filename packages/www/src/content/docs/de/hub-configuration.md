---
title: "Hub-Konfiguration"
description: "Hub-Umgebungen mit Labels konfigurieren: Routen, Container-Vorlagen, Docker pro Benutzer, Limits, Hooks, Leerlauf-Timeout und der flüchtige Modus."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: de
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub-Konfiguration

Das gesamte Verhalten des Hubs wird mit Labels am Hub-Dienst festgelegt. Secrets gehören in `hub/.env`, nie in Labels. Die Installation beschreibt der [Hub](/de/docs/hub).

## Routen

`rediacc.hub.route.<prefix>=<port>` ordnet `<prefix>.<domain>` einem Port im Container des Benutzers zu.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Jedes Präfix braucht außerdem einen Traefik-Router, der auf den Hub-Port zeigt.

## Container-Vorlage

| Label | Bedeutung | Standard |
|---|---|---|
| `rediacc.hub.image` | Container-Image | Flag `--container-image` |
| `rediacc.hub.command` | Startbefehl, kompatibel mit `bash -c` | keiner |
| `rediacc.hub.user` | Container-Benutzer, Nicht-Root empfohlen | `vscode` |
| `rediacc.hub.workspace` | Einhängepunkt des Workspace | `/workspace` |
| `rediacc.hub.shm_size` | Shared Memory in Bytes | 1 GB |
| `rediacc.hub.docker` | `per-user` gibt jedem Benutzer einen eigenen Docker-Daemon | keiner |

Der Befehl kann `__SERVICE_IP__` (oder `${SERVICE_IP}`) für die eigene Adresse des Containers verwenden. Die Form mit `__` vermeidet eine vorzeitige Auflösung durch Compose.

## Docker pro Benutzer

Mit `rediacc.hub.docker=per-user` erhält jeder Benutzer einen eigenen `dockerd`, der in seinem Container als `/var/run/docker.sock` verfügbar ist. Benutzer führen `docker build` und `docker run` ohne privilegierte Container oder Docker-in-Docker aus und sehen weder Container noch Images anderer Benutzer. Das Data-Root bleibt zwischen Sitzungen erhalten, sodass zwischengespeicherte Images nach einem Leerlauf-Timeout weiterhin vorhanden sind.

## Limits

| Label | Beispiel | Gilt für |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 Kerne) | Den Container und den Daemon des Benutzers |
| `rediacc.hub.limits.memory` | `8G` | Den Container und den Daemon des Benutzers |

## Mehrere Vorlagen

Benutzer wählen bei der Anmeldung mit `https://code.example.com/_hub/login?template=python` eine Vorlage. Ein Wechsel der Vorlage bei einer späteren Anmeldung baut den Container neu auf. Vorlagen werden mit `rediacc.hub.templates.<name>.<field>` definiert, wobei die Felder `image`, `command` und `user` sind. `rediacc.hub.template` nennt die Standardvorlage.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Die flachen Labels `rediacc.hub.image` und `rediacc.hub.command` definieren die implizite Standardvorlage.

## Lifecycle-Hooks

Hooks laufen im Container als Container-Benutzer.

| Label | Läuft |
|---|---|
| `rediacc.hub.hook.on_create` | Nachdem ein Container angelegt wurde, auch nach einem Leerlauf-Timeout |
| `rediacc.hub.hook.checkpoint.pre_dump` | Wird in dieser Version nicht aufgerufen |
| `rediacc.hub.hook.checkpoint.post_restore` | Wird in dieser Version nicht aufgerufen |

## Leerlauf-Timeout

Ist ein Container länger als `--idle-timeout` im Leerlauf, entfernt der Hub ihn und stoppt den Daemon des Benutzers. Der Workspace und der Home-Ordner bleiben erhalten, außer im flüchtigen Modus. Der nächste Aufruf legt einen neuen Container an. Die Dateien im Workspace und im Home-Ordner sind da. Laufende Programme, Terminalsitzungen und alles, was an anderer Stelle im Container installiert wurde, sind nicht mehr da. `--idle-timeout=0` lässt Container unbegrenzt laufen.

`--checkpoint` und das Label `rediacc.hub.checkpoint` haben in dieser Version keine Wirkung.

## Flüchtiger Modus

`rediacc.hub.mode=ephemeral` liefert mit jedem neuen Container eine saubere Umgebung, für Demos, Schulungen oder CI. Der Workspace liegt im RAM, es gibt keinen dauerhaften Home-Ordner, und alle Dateien verschwinden mit dem Container. Der Standard, `persistent`, behält den Workspace und den Home-Ordner.

## Verwandte Themen

- [Hub](/de/docs/hub)
- [Hub-OAuth](/de/docs/hub-oauth)
- [Hub-Betrieb](/de/docs/hub-operations)
