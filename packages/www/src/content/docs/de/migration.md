---
title: "Migrationsleitfaden"
description: "Ein bestehendes Projekt mit seinen Dateien, Docker-Diensten und Datenbanken in ein verschlüsseltes Rediacc-Repository verschieben."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: de
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Migrationsleitfaden

Ein bestehendes Projekt, ob auf einem herkömmlichen Server oder einer Entwicklungsmaschine, zieht in sechs Schritten in ein verschlüsseltes Repository um: das Repository anlegen, die Dateien hochladen, die Eigentümerschaft korrigieren, ein Rediaccfile hinzufügen, die Compose-Datei anpassen und die Dienste starten. Voraussetzungen sind eine installierte [rdc-CLI](/de/docs/installation) und eine Maschine, die die [Maschineneinrichtung](/de/docs/setup) durchlaufen hat.

## 1. Ein Repository anlegen

Dimensionieren Sie es für das Projekt plus Docker-Images und Container-Daten.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Ein gestopptes Repository lässt sich mit `rdc repo resize` vergrößern, ein laufendes mit `rdc repo expand`.

## 2. Die Dateien hochladen

Binden Sie das Repository ein, ohne Dienste zu starten, sehen Sie sich die Übertragung vorab an und laden Sie dann hoch.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Spätere Synchronisierungen, die das lokale Verzeichnis exakt abbilden müssen, fügen `--mirror` hinzu, was entfernte Dateien löscht, die lokal nicht existieren. Führen Sie es zuerst mit `--dry-run` aus. Weitere Optionen stehen unter [Tools](/de/docs/tools).

## 3. Die Dateieigentümerschaft korrigieren

Hochgeladene Dateien gehören dem lokalen Benutzer. Repository-Dateien haben einen gemeinsamen Eigentümer, sodass VS Code, Terminals und Werkzeuge alle denselben Zugriff haben. Dieser Befehl setzt ihn:

```bash
rdc repo admin ownership my-project
```

Existieren Docker-Container, erkennt der Befehl deren beschreibbare Datenverzeichnisse und überspringt sie, weil Dienste wie MariaDB oder Nextcloud ihre Dateien unter eigenen Benutzern besitzen.

- Führen Sie ihn nach dem Upload aus.
- Führen Sie ihn nach dem ersten `repo up` erneut aus, wenn Datenverzeichnisse ausgenommen werden sollen. Bevor Container gelaufen sind, wird nichts ausgenommen, und Container legen ihre Daten beim ersten Start neu an.
- `--uid <uid>` wählt für Altdateien einen anderen Eigentümer. Behalten Sie bei neuen Repositories den Standard.

## 4. Ein Rediaccfile hinzufügen

Das `Rediaccfile` im Projektstamm legt fest, wie Dienste starten und stoppen.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Nutzen Sie `renet compose --`, nie `docker compose` oder `sudo docker`. Der Wrapper ergänzt das Host-Netzwerk, die Adressen pro Dienst und die Diensterkennung, auf die Repositories angewiesen sind, und ein bloßes `docker compose` wird bei der Validierung abgelehnt. `sudo` verwirft außerdem `DOCKER_HOST`, was Container an den System-Daemon schickt. Einzelheiten zum Lifecycle stehen unter [Dienste](/de/docs/services).

## 5. Die Compose-Datei anpassen

Entfernen Sie `ports:`-Zuordnungen und `network_mode` und verbinden Sie Dienste über den Namen. Die Einzelheiten und ein Vorher-nachher-Beispiel stehen unter [Compose-Dateien migrieren](/de/docs/migration-compose).

## 6. Die Dienste starten

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` bindet das Repository ein, startet seinen Docker-Daemon und führt `up()` aus den Rediaccfiles aus. Damit Dienste nach einem Neustart des Servers automatisch starten, führen Sie `rdc repo admin autostart enable my-project` aus, was einen Schlüssel auf dem Server ablegt, sodass jeder mit Root-Rechten das Repository einbinden kann. Siehe [Dienste](/de/docs/services-autostart).

## Datenbanken und Abhängigkeiten

Bei Projekten mit einer Datenbank, etwa WordPress mit MariaDB oder einer API mit Redis, laden Sie die Dateien hoch, führen `repo up` aus, damit die Container ihre Datenverzeichnisse anlegen, und führen dann die Korrektur der Eigentümerschaft aus. Lassen Sie `node_modules` beim Upload weg und installieren Sie Abhängigkeiten in `up()`.

## Fehlerbehebung

| Symptom | Lösung |
|---------|-----|
| Permission denied nach dem Upload | `rdc repo admin ownership my-project` ausführen |
| Ein Container funktioniert nach der Korrektur der Eigentümerschaft nicht mehr | Mit `rdc repo down` stoppen, das Datenverzeichnis dieses Containers löschen und `rdc repo up` ausführen, der Container legt es neu an |
| Ein Container startet nicht | `rdc repo logs my-project -c <container>` lesen und prüfen, dass der Dienst über `renet compose` gestartet wurde |

## Verwandte Themen

- [Compose-Dateien migrieren](/de/docs/migration-compose)
- [Dienste](/de/docs/services)
- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
