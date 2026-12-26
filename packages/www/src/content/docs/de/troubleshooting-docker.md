---
title: "Fehlerbehebung: Docker"
description: "Container im falschen Docker-Daemon, Container ohne Netzwerk und einen Repository-Daemon beheben, der nach einem Upgrade des Rediacc-Agenten fehlschlägt."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: de
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Fehlerbehebung: Docker

Jedes Repository betreibt einen eigenen Docker-Daemon, isoliert vom Host und von anderen Repositories. Die meisten Überraschungen mit Docker entstehen dadurch, dass man mit dem falschen Daemon spricht, oder durch diese Isolation.

## Docker-Befehle nutzen den falschen Daemon

Jedes Repository hat einen eigenen Docker-Daemon. Führen Sie Docker-Befehle über die Repository-Shell aus, die den richtigen Daemon wählt:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Container, die im eigenen Docker des Hosts erscheinen, stammen meist von `sudo docker` in einem Rediaccfile. `sudo` verwirft die Umgebung, die den Repository-Daemon auswählt, und Rediacc blockiert den Aufruf. Entfernen Sie `sudo`: Rediaccfile-Funktionen laufen bereits mit den Rechten, die sie brauchen.

## Kein Netzwerk in `docker run`

Ein Container, der mit einem einfachen `docker run` in einer Repository-Shell gestartet wird, hat kein routbares Netzwerk, sodass `apt update`, `pip install` und `curl` an DNS scheitern. Das ist beabsichtigt: Repositories sind voneinander isoliert, und Dienste, die mit `renet compose` gestartet werden, erhalten eigene Adressen. Für einen einmaligen Container fügen Sie `--network host` hinzu:

```bash
docker run --rm --network host -it ubuntu bash
```

Für Produktionsdienste nutzen Sie ein Rediaccfile ([Dienste](/de/docs/services)).

## Der Daemon scheitert nach einem Upgrade des Rediacc-Agenten

Die Docker-Konfiguration des Repositorys wird bei jedem Start neu aufgebaut, sodass keine Migration nötig ist. Starten Sie die Repository-Daemons auf der installierten Version neu, ein Repository nach dem anderen. Dabei werden die Container jedes Repositorys neu gestartet:

```bash
rdc machine restart-services server-1 --include-docker
```

Wenn ein Repository weiterhin scheitert, stoppen und starten Sie es und lesen Sie dann die Befunde der Maschine:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Verwandte Themen

- [Fehlerbehebung](/de/docs/troubleshooting)
- [Dienste](/de/docs/services)
