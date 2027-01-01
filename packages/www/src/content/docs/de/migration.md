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
sourceHash: "4501bb7c04b05623"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Migrationsleitfaden

Ein bestehendes Projekt, ob auf einem herkömmlichen Server oder einer Entwicklungsmaschine, zieht in sechs Schritten in ein verschlüsseltes Repository um: das Repository anlegen, die Dateien hochladen, die Eigentümerschaft korrigieren, ein Rediaccfile hinzufügen, die Compose-Datei anpassen und die Dienste starten. Voraussetzungen sind eine installierte [rdc-CLI](/de/docs/installation) und eine Maschine, die die [Maschineneinrichtung](/de/docs/setup) durchlaufen hat.

Ein Repository enthält die App und ihre Daten. Das Betriebssystem des Quellservers wird nicht mit verschoben.

## Zuerst die App prüfen

`rdc repo import-check` prüft eine App dort, wo sie heute läuft, und bereitet ihren Umzug vor. Der Befehl liest nur: Er ändert nichts an der Quelle, installiert dort nichts und führt keinen der Schritte aus, die er ausgibt.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Die Quelle ist eine Linux-Maschine, die den SSH-Schlüssel der Konfiguration akzeptiert. Sie braucht kein `rdc machine setup`. Ohne `-m` prüft der Befehl den Computer, auf dem er läuft, und `--path <dir>` prüft einen Quellcodebaum.

Der Bericht beginnt mit einer Zeile für jede App und ihr Ergebnis:

| Ergebnis | Bedeutung |
|---------|---------|
| bereit | Ein Repository akzeptiert die Compose-Datei, wie sie ist |
| Änderungen nötig | Ein Repository akzeptiert sie nach den aufgelisteten Änderungen |
| braucht zuerst einen Container | Die App läuft außerhalb eines Containers, oder ihr Quellcode hat kein Dockerfile |
| kann so nicht umziehen | Ein Repository lehnt eine Einstellung ab, die die App verwendet, oder die App läuft nur unter Windows |
| unbekannt | Etwas konnte nicht gelesen werden, und der Bericht sagt, was |

Eine App, die bereit ist oder Änderungen braucht, erhält außerdem eine Repository-Größe, einen Entwurf für das Rediaccfile und die Befehle für den Umzug in der richtigen Reihenfolge. Der Bericht nennt Secrets und zeigt nie ihre Werte. Am Ende steht, was nicht geprüft wurde. Mit `-o json` liest ein KI-Agent denselben Bericht.

Eine Datenbank darf nicht Datei für Datei kopiert werden, während sie schreibt. Die Schritte stoppen die App für die Kopie und starten sie danach wieder.

Eine Windows-Maschine kann nicht untersucht werden. Der Befehl sagt das und gibt stattdessen eine Checkliste aus. Mit `--path` liest er die .NET-Projekte eines Quellcodebaums und sagt, welche davon unter Linux laufen können.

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

Nutzen Sie `renet compose --`, den Befehl des Rediacc-Agenten auf der Maschine, nie `docker compose` oder `sudo docker`. Der Wrapper ergänzt das Host-Netzwerk, die Adressen pro Dienst und die Diensterkennung, auf die Repositories angewiesen sind, und ein bloßes `docker compose` wird bei der Validierung abgelehnt. `sudo` verwirft außerdem `DOCKER_HOST`, was Container an den System-Daemon schickt. Einzelheiten zum Lifecycle stehen unter [Dienste](/de/docs/services).

## 5. Die Compose-Datei anpassen

Entfernen Sie `ports:`-Zuordnungen und `network_mode` und verbinden Sie Dienste über den Namen. Die Einzelheiten und ein Vorher-nachher-Beispiel stehen unter [Compose-Dateien migrieren](/de/docs/migration-compose).

## 6. Die Dienste starten

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` bindet das Repository ein, startet seinen Docker-Daemon und führt `up()` aus den Rediaccfiles aus. Damit Dienste nach einem Neustart des Servers automatisch starten, führen Sie `rdc repo admin autostart enable my-project` aus, was einen Schlüssel auf dem Server ablegt, sodass jeder mit Root-Rechten das Repository einbinden kann. Siehe [Autostart beim Booten](/de/docs/services-autostart).

## Datenbanken und Abhängigkeiten

Bei Projekten mit einer Datenbank, etwa WordPress mit MariaDB oder einer API mit Redis, laden Sie die Dateien hoch, führen `repo up` aus, damit die Container ihre Datenverzeichnisse anlegen, und führen dann die Korrektur der Eigentümerschaft aus. Eine Datenbank, die bereits Daten enthält, wird auf der Quelle gestoppt, bevor ihre Dateien kopiert werden, oder mit ihrem eigenen Dump-Werkzeug übertragen. Lassen Sie `node_modules` beim Upload weg und installieren Sie Abhängigkeiten in `up()`.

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
