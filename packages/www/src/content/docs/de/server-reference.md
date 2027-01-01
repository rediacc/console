---
title: "Server-Referenz"
description: "Wo die Dateien eines Repositorys liegen, welche Hintergrunddienste Repositories am Laufen halten und gängige Aufgaben auf einem Rediacc-Server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: de
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Server-Referenz

Diese Seite beschreibt, was ein Rediacc-Server bietet, wenn eine Aufgabe mehr braucht als die alltäglichen `rdc`-Befehle: wo die Dateien eines Repositorys liegen, was Repositories am Laufen hält und wie man gängige Aufgaben erledigt. Die meiste Arbeit erfolgt von einer Workstation mit `rdc`. Den Gesamtaufbau beschreibt die [Architektur](/de/docs/architecture), die beiden Teile von Rediacc [Die CLI und der Server-Agent](/de/docs/cli-and-server-agent).

## Verzeichnisaufbau

Der Datastore hält alle Repositories der Maschine, standardmäßig unter `/mnt/rediacc`. Die Dateien eines Repositorys sind nur lesbar, solange es eingebunden ist, und eine mit `rdc term connect my-app` geöffnete Shell startet darin. Jeder Dienst hat ein eigenes Verzeichnis:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker-Images, Volumes und Containerdaten liegen ebenfalls im Repository, sind daher mit ihm verschlüsselt und wandern mit ihm in Backups und Forks.

## systemd-Dienste

Der Rediacc-Agent läuft als Hintergrunddienste auf der Maschine und braucht im Normalbetrieb keine Aufmerksamkeit. Diese Dienste:

- Betreiben einen isolierten Docker-Daemon pro eingebundenem Repository.
- Halten die Routen des Reverse Proxys mit den laufenden Containern synchron.
- Binden Autostart-Repositories beim Booten ein und starten alle paar Minuten jedes Autostart-Repository neu, das ausgefallen ist.

`rdc machine status server-1` zeigt sie an, und `rdc machine health server-1` meldet einen Dienst, der nicht läuft. Nach einem Upgrade bringt `rdc machine restart-services server-1` sie auf die neue Version. Siehe [Autostart](/de/docs/services-autostart).

## Gängige Aufgaben

### Einen Befehl in einem Container ausführen

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Dienste nach einer Konfigurationsänderung neu anlegen

Führen Sie `rdc repo up` erneut von der Workstation aus:

```bash
rdc repo up my-app
```

Geänderte Container werden neu angelegt. In einer Repository-Shell erledigt `renet compose -- up -d`, ausgeführt aus dem Verzeichnis mit der `docker-compose.yml`, dasselbe für einen einzelnen Dienst.

### Herausfinden, welcher Daemon einen Container ausführt

```bash
rdc machine status server-1
```

Der Bericht listet jedes Repository mit seinen Containern auf. `rdc repo status my-app` beschränkt ihn auf ein Repository.

### Ein Repository anlegen und starten

1. Legen Sie es an. Repositories sind standardmäßig verschlüsselt:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Fügen Sie `docker-compose.yml` und ein `Rediaccfile` zum Repository hinzu.
3. Starten Sie es:

   ```bash
   rdc repo up my-app
   ```

## Tipps

- Führen Sie Compose aus dem Verzeichnis aus, das die `docker-compose.yml` enthält.
- Ändern Sie den Adress-Slot eines Dienstes in `.rediacc.json` nach dem Deployment nie.
- Führen Sie hin und wieder `rdc machine prune server-1 --dry-run` aus, um übrig gebliebene Ressourcen zu finden.
- Erstellen Sie vor riskanten Änderungen einen Backup-Snapshot (`rdc backup snapshot`).
- Der Verlust des Passworts eines Repositorys bedeutet den Verlust seiner Daten.

## Verwandte Themen

- [Server-Referenz: Befehle](/de/docs/server-reference-commands)
- [Server-Referenz: Speicher](/de/docs/server-reference-storage)
- [Netzwerk](/de/docs/networking)
- [Hub](/de/docs/hub)
