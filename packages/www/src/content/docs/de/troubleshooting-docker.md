---
title: "Fehlerbehebung: Docker"
description: "Container im falschen Docker-Daemon, Container ohne Netzwerk und einen Repository-Daemon beheben, der nach einem renet-Upgrade fehlschlägt."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: de
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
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

Ein Container, der mit einem einfachen `docker run` in einer Repository-Shell gestartet wird, hat kein routbares Netzwerk, sodass `apt update`, `pip install` und `curl` an DNS scheitern. Das ist beabsichtigt: Repositories sind voneinander isoliert, und Dienste nutzen über `renet compose` das Host-Netzwerk. Für einen einmaligen Container fügen Sie `--network host` hinzu:

```bash
docker run --rm --network host -it ubuntu bash
```

Für Produktionsdienste nutzen Sie ein Rediaccfile ([Dienste](/de/docs/services)).

## Der Daemon scheitert nach einem renet-Upgrade

Die Docker-Konfiguration des Repositorys wird bei jedem Start neu erzeugt, sodass keine Migration nötig ist. Starten Sie den Daemon-Dienst auf der Maschine neu und lesen Sie das Journal, wenn er weiter scheitert:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

Die Netzwerk-ID erscheint in `rdc repo status my-app@server-1`.

## Verwandte Themen

- [Fehlerbehebung](/de/docs/troubleshooting)
- [Dienste](/de/docs/services)
