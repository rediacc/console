---
title: "Hub-Konfiguration"
description: "Hub-Umgebungen mit Labels konfigurieren: Routen, Container-Vorlagen, Docker pro Benutzer, Limits, Hooks, Checkpoints und der flüchtige Modus."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: de
sourceHash: "9f048aa92252b14f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

Mit `rediacc.hub.docker=per-user` erhält jeder Benutzer einen eigenen `dockerd`, der in seinem Container als `/var/run/docker.sock` verfügbar ist. Benutzer führen `docker build` und `docker run` ohne privilegierte Container oder Docker-in-Docker aus und sehen weder Container noch Images anderer Benutzer. Das Data-Root bleibt zwischen Sitzungen erhalten, sodass zwischengespeicherte Images Leerlauf-Checkpoints überstehen.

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
| `rediacc.hub.hook.on_create` | Nachdem der Container erstmals angelegt wurde |
| `rediacc.hub.hook.checkpoint.pre_dump` | Vor einem Checkpoint, um Prozesse zu stoppen, die sich nicht per Checkpoint sichern lassen (X-Server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Nach einer Wiederherstellung, um sie neu zu starten |

## Checkpoint und Leerlauf-Timeout

Starten Sie den Hub mit `--checkpoint` und einem `--idle-timeout` ungleich null. Leerlaufende Container werden dann per Checkpoint gesichert, und der Daemon des Benutzers stoppt. Die nächste Anmeldung stellt offene Dateien, Prozesse und Terminalsitzungen in Sekunden wieder her. Nach drei aufeinanderfolgenden Checkpoint-Fehlern bei einem Benutzer fällt der Hub darauf zurück, den Container dieses Benutzers zu stoppen und neu anzulegen. `--idle-timeout=0` lässt Container unbegrenzt laufen.

## Flüchtiger Modus

`rediacc.hub.mode=ephemeral` liefert bei jeder Anmeldung eine saubere Umgebung, für Demos, Schulungen oder CI. Der Workspace liegt im RAM, und der Container wird beim Stoppen entfernt. Der Standard, `persistent`, behält den Workspace.

## Verwandte Themen

- [Hub](/de/docs/hub)
- [Hub-OAuth](/de/docs/hub-oauth)
- [Hub-Betrieb](/de/docs/hub-operations)
