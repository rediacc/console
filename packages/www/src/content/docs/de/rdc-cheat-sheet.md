---
title: RDC-CLI-Spickzettel
description: "Kurzreferenz für die rdc-Befehle, die bei jedem Deployment gebraucht werden. Mit --help an jedem Befehl erhalten Sie alle Optionen."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: de
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# RDC-CLI-Spickzettel

Die Befehle, die bei jedem Deployment vorkommen, nach Aufgaben gruppiert. Ein Repository wird mit einer Ref benannt: `name`, `name:tag` für einen Fork, optional `name@machine`. Backup- und Migrationsbefehle stehen im [Backup-Spickzettel](/de/docs/rdc-cheat-sheet-backup). Führen Sie jeden Befehl mit `--help` für alle Optionen aus.

## Repository-Lifecycle

| Befehl | Beschreibung |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Ein Repository anlegen |
| `rdc repo up <repo>` | Ein Repository einbinden und bereitstellen |
| `rdc repo down <repo>` | Ein Repository stoppen, `--unmount` sperrt es zusätzlich |
| `rdc repo list [-m <machine>]` | Repositories auflisten |
| `rdc repo fork <repo> --tag <tag>` | Fast sofortiger Fork, der unveränderte Daten teilt, `--up` startet ihn |
| `rdc repo promote <repo>:<tag>` | Einen validierten Fork in die Produktion übernehmen |
| `rdc repo resize <repo> --size <size>` | Die Größe eines gestoppten Repositorys ändern, `repo expand` vergrößert ein laufendes |
| `rdc repo delete <repo>` | Ein Repository löschen. Der Datenträger einer App wird mindestens 7 Tage aufbewahrt |
| `rdc repo undelete <repo>` | Eine gelöschte App zurückholen |

## Genaue Dateilisten für Backups

`rdc backup browse --at` zeigt die Dateien in einem gespeicherten Snapshot. Bei einem Repository, das nicht von selbst beim Booten startet, wird diese Liste aus den aktuellen Dateien gelesen und kann geringfügig vom Snapshot abweichen. Wiederhergestellte Dateien sind in beiden Fällen korrekt. Das genaue Durchsuchen macht die Liste exakt. Es ist standardmäßig aus und benötigt cryptsetup 2.7 oder neuer auf der Maschine.

| Befehl | Beschreibung |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | Einschalten; beginnt beim nächsten Einbinden. `--yes` überspringt die Rückfrage |
| `rdc repo exact-browse disable <repo>` | Ausschalten und den Schlüssel sofort entfernen; `-m <machine>` statt eines Repositorys erfasst die ganze Maschine |
| `rdc repo exact-browse status <repo>` | Die Einstellung anzeigen; `keyActive` sagt, ob der Schlüssel im Speicher liegt |

Solange das Repository eingebunden ist, bleibt eine zweite Kopie seines Verschlüsselungsschlüssels im Kernel-Speicher. Programme können sie nicht lesen, und sie wird nie auf die Festplatte geschrieben. Root auf der Maschine kann damit andere Kopien des Repositorys öffnen. Auf einer Maschine, deren Kernel mit `lockdown=confidentiality` läuft, sollte es ausgeschaltet bleiben: Dort gibt es Root eine Befugnis, die Root sonst nicht hat.

Nach `disable` muss `status` für `keyActive` den Wert `no` zeigen. Auf der Maschine findet `sudo keyctl search @u logon rediacc:vk:<guid>` dann keinen Schlüssel.

## Secrets pro Repository

Nur schreibbare Zugangsdaten zur Bereitstellungszeit. `get` liefert einen Digest, nie den Wert. Forks erben keine Secrets, setzen Sie sie daher ausdrücklich am Fork. Siehe [Repositories](/de/docs/repositories-secrets).

| Befehl | Beschreibung |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Ein Secret mit dem Wert von stdin anlegen, `--mode env\|file` wählt die Zustellung |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Ein Secret entfernen, mit seinem Wert von stdin als Nachweis, danach das neue setzen. `--rotate-secret` überspringt die Prüfung und wird protokolliert |
| `rdc repo secret list <repo>` | Namen und Zustellmodi |
| `rdc repo secret get <repo> --key <KEY>` | Digest und Modus |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Ein Secret löschen |

## Maschinen

| Befehl | Beschreibung |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Eine Maschine registrieren |
| `rdc machine setup <machine>` | Eine Maschine bereitstellen |
| `rdc machine status <machine>` | Vollständiger Status, mit `--system`, `--containers`, `--repositories`, `--services`, `--network` oder `--block-devices` eingegrenzt |
| `rdc machine prune <machine>` | Verwaiste Ressourcen entfernen, `--dry-run` zeigt eine Vorschau |
| `rdc machine deprovision <machine>` | Eine per Cloud bereitgestellte Maschine zerstören |

## Terminal, Container und Synchronisierung

| Befehl | Beschreibung |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Eine Shell auf einer Maschine oder in einem Repository |
| `rdc term connect <repo> -c "<command>"` | Einen Befehl ausführen und beenden |
| `rdc repo sync upload <repo> --local <paths...>` | Dateien oder Verzeichnisse hochladen |
| `rdc repo sync download <repo> --local <dir>` | Ein Verzeichnis herunterladen |
| `rdc repo logs <repo> -c <container> --follow` | Container-Logs streamen |
| `rdc repo exec <repo> -c <container> -- <command>` | Einen Befehl in einem Container ausführen, `-i` für eine Shell |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Einen Container-Port weiterleiten |
| `rdc vscode connect <repo>` | Remote-SSH-Sitzung, `--browser` liefert den Editor im Browser |

## Konfiguration

| Befehl | Beschreibung |
|---------|-------------|
| `rdc config init <name>` | Eine benannte Config anlegen |
| `rdc config list` | Configs auflisten, `show` und `current` prüfen |
| `rdc --config <name> <command>` | Mit einer benannten Config ausführen |
| `rdc doctor` | Die Toolchain und das Setup prüfen |

## Feedback

| Befehl | Beschreibung |
|---------|-------------|
| `rdc feedback report --last` | Einen Bericht zum jüngsten fehlgeschlagenen Befehl vorab ansehen, `--yes` sendet ihn |
| `rdc feedback list` | Berichte verfolgen |

## Verwandte Themen

- [Backup-Spickzettel](/de/docs/rdc-cheat-sheet-backup)
- [CLI-Referenz](/de/docs/cli-application)
- [Tools](/de/docs/tools)
- [Fehlerbehebung](/de/docs/troubleshooting)
