---
title: Schnellstart
description: rdc installieren, einen Server hinzufügen und einen containerisierten Dienst in einem verschlüsselten Repository ausführen.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: de
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Schnellstart

Rediacc betreibt verschlüsselte, isolierte Container-Umgebungen auf Servern, die dem Kunden gehören. Ein Repository ist eine verschlüsselte Datei auf der Platte, die nach dem Einbinden zu einem Ordner mit eigenem Docker-Daemon und eigenen Anwendungsdaten wird. Diese Seite führt von einer frischen Workstation zu einem laufenden Dienst und einem Fork davon.

Beteiligt sind zwei Werkzeuge. `rdc` ist die CLI auf der Workstation. Der Rediacc-Agent läuft auf dem Server und wird von `rdc machine setup` installiert, sodass auf dem Server nichts von Hand installiert wird.

## Die CLI installieren

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` prüft die Toolchain und den SSH-Schlüssel. Windows, Paketmanager und Docker behandelt die [Installation](/de/docs/installation), die Server-Anforderungen stehen unter [Anforderungen](/de/docs/requirements).

## rdc einen SSH-Schlüssel geben

Der Server muss dem öffentlichen Schlüssel der Workstation vertrauen.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Den Server hinzufügen und einrichten

Wenn Sie ein Konto haben, führen Sie `rdc auth login` und danach [`rdc vault enable`](/de/docs/config-storage-sync) aus, bevor Sie einen Server hinzufügen. Das Kontoportal zeigt dann die Server und Apps dieses Computers an.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Das Setup scannt die Host-Schlüssel, installiert den Rediacc-Agenten und legt den verschlüsselten Datastore an. Die Optionen stehen unter [Maschineneinrichtung](/de/docs/setup).

## Ein Repository anlegen und starten

1. Legen Sie ein Repository mit 2 GB an. Es wird eingebunden, und sein Docker-Daemon startet:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Listen Sie die Vorlagen auf und wenden Sie eine an. Ein Repository braucht eine `docker-compose.yml` und ein `Rediaccfile`, bevor etwas starten kann:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Starten Sie die Dienste und prüfen Sie dann den Zustand:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` bindet das Repository bei Bedarf ein.

## Im Repository arbeiten

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code und das Terminal öffnen sich in der Sandbox des Repositorys, wo `docker ps` nur die Container dieses Repositorys auflistet. Der Tunnel leitet einen Container-Port an `localhost` weiter. Dateiübertragung und weitere Optionen stehen unter [Tools](/de/docs/tools).

## Das Repository forken

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Ein Fork ist eine isolierte Kopie, die unveränderte Daten mit dem Original teilt, sodass sie unabhängig von der Größe des Repositorys in Sekunden bereit ist. Er ist ein sicherer Ort, um eine Migration oder ein Upgrade zu testen. Das Löschen des Forks lässt das Original unberührt.

## Sichern und verschieben

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snapshots gehen in den Chunk-Store und brauchen einen Account-Server und ein lizenziertes Repository. `repo push` kopiert ein Repository auf eine andere Maschine. Zeitpläne, Aufbewahrung und Wiederherstellungen stehen unter [Backup & Wiederherstellung](/de/docs/backup-restore).

## Verwandte Themen

- [Repositories](/de/docs/repositories) zu Größenänderung, Fork und Promote
- [Dienste](/de/docs/services) zum Rediaccfile
- [Netzwerk](/de/docs/networking) zu Domains und TLS
- [Architektur](/de/docs/architecture) zum Isolationsmodell
- [Migrationsleitfaden](/de/docs/migration), um ein bestehendes Projekt zu übernehmen
- [Regeln von Rediacc](/de/docs/rules-of-rediacc) vor dem ersten Produktions-Deployment
- [Fehlerbehebung](/de/docs/troubleshooting)
