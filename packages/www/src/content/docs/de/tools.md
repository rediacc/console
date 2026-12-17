---
title: "Tools"
description: "Dateien synchronisieren, Terminals öffnen, Ports tunneln und VS Code über SSH mit Maschinen und Repositories verbinden."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: de
sourceHash: "bb3fdb758215a1a5"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Tools

Vier Befehle decken die tägliche Arbeit mit Maschinen und Repositories ab: `repo sync` verschiebt Dateien, `term` öffnet Shells, `repo logs` und `repo exec` erreichen Container, und `vscode` öffnet einen Editor. Alle laufen über SSH und brauchen keinen Agenten auf dem Server. Selbst-Updates der CLI stehen unter [Installation](/de/docs/installation).

## Dateien synchronisieren

`repo sync` nutzt rsync über SSH. Remote-Pfade sind relativ zum Repository-Mount.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` akzeptiert beim Upload mehrere Pfade. `--remote` und `--remote-file` schließen sich gegenseitig aus, und `--remote-file` nimmt genau eine lokale Datei.

| Option | Beschreibung |
|--------|-------------|
| `--dry-run` | Änderungen vorab ansehen, ohne zu übertragen |
| `--mirror` | Zusätzliche Dateien am Ziel löschen, nur bei Verzeichnisquellen |
| `--verify` | Prüfsummen nach der Übertragung verifizieren |
| `--exclude <patterns...>` | Passende Pfade überspringen |

## Ein Terminal öffnen

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Ein Maschinenname öffnet eine Shell auf dem Server. Ein Repository-Name öffnet eine Shell in der Sandbox des Repositorys, mit `DOCKER_HOST` auf den eigenen Daemon des Repositorys gesetzt, sodass `docker ps` nur dessen Container auflistet. `-c` führt einen Befehl aus und beendet.

## Container erreichen

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Beide Befehle benennen den Container mit `-c`. `repo logs` nimmt außerdem `--lines <n>` und `--timestamps`. `repo exec` nimmt `-i`, um stdin offen zu halten, was eine Shell braucht, und `-u <user>`.

Den Container-Zustand über eine Maschine hinweg liefert `rdc machine status server-1 --containers`.

## Einen Port weiterleiten

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Der Tunnel öffnet einen lokalen Port, der den Container erreicht. Ohne `--port` erkennt der Befehl den Port eines einzelnen laufenden Containers.

## VS Code nutzen

Installieren Sie die Erweiterung [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) und führen Sie dann aus:

```bash
rdc vscode connect my-app
```

Der Befehl findet VS Code, schreibt die SSH-Konfiguration und öffnet ein Remote-SSH-Fenster im Pfad des Repositorys. Verwandte Befehle:

`rdc vscode list` zeigt die von ihm angelegten Verbindungen, `rdc vscode cleanup` entfernt sie (`--all` für jede) und `rdc vscode check` verifiziert VS Code und die Erweiterung.

### VS Code im Browser

Ohne lokales VS Code liefern Sie den Editor aus der Sandbox des Repositorys aus und öffnen ihn in einem beliebigen Browser:

```bash
rdc vscode connect my-app --browser
```

Der Editor-Server wird einmalig auf der Maschine installiert und läuft in der Sandbox, sodass Dateibaum und Terminal genau das sehen, was das Repository sieht. Ein SSH-Tunnel und eine URL pro Sitzung öffnen den Browser. Der Server läuft nach dem Schließen des Tunnels weiter, sodass eine erneute Verbindung ihn wiederverwendet. Verwalten Sie ihn mit `rdc vscode serve status my-app` und `rdc vscode serve stop my-app`.

| Option | Beschreibung |
|--------|-------------|
| `--no-open` | Die URL ausgeben, statt den Browser zu öffnen |
| `--url-only` | Eine URL-Zeile für Skripte ausgeben und den Tunnel halten |
| `--server-provider <id>` | `openvscode` (Standard) oder `code-server` |
| `--server-archive <file>` | Aus einem Tarball installieren, der bereits auf der Maschine liegt, ohne Internet |

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Die CLI und der Server-Agent](/de/docs/rdc-vs-renet)
- [Spickzettel](/de/docs/rdc-cheat-sheet)
- [Fehlerbehebung](/de/docs/troubleshooting)
