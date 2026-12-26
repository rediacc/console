---
title: "Fehlerbehebung"
description: "Lösungen für häufige Probleme mit SSH, Einrichtung, Repositories, Diensten, Docker und Terminal und wie man den Support kontaktiert."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: de
sourceHash: "872f870150eec9b2"
sourceCommit: "79992ed9c5402e9ca4182f9e7c3652c1d3f7b50d"
---

# Fehlerbehebung

Die meisten Probleme zeigen sich an einigen wenigen Stellen: der SSH-Verbindung, der Maschineneinrichtung, den Diensten eines Repositorys oder seinem Docker-Daemon. Beginnen Sie mit `rdc doctor`, das die CLI, den Rediacc-Agenten, Docker und die aktive Config prüft und mit `0`, `1` (Warnungen) oder `2` (Fehler) endet.

## Die SSH-Verbindung scheitert

1. Testen Sie die Verbindung mit `rdc term connect server-1 -c "hostname"`. Es prüft DNS, den SSH-Port und die Schlüsselauthentifizierung in einem Schritt.
2. Bestätigen Sie Adresse, Benutzer und Port mit `rdc machine list`.
3. Verbinden Sie sich von Hand mit `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, um ein CLI-Problem von einem Netzwerkproblem zu trennen.
4. Aktualisieren Sie die Host-Schlüssel mit `rdc machine scan-keys server-1`.

## Host-Schlüssel stimmt nicht überein

Ein neu installierter Server oder geänderte SSH-Schlüssel führen zu „host key verification failed“. Rufen Sie die neuen Schlüssel ab, was die Config aktualisiert:

```bash
rdc machine scan-keys server-1
```

## Die Maschineneinrichtung scheitert

- Der SSH-Benutzer braucht `sudo` ohne Passwort.
- Der Server braucht freien Plattenplatz.
- Führen Sie es mit `--debug` für ausführliche Ausgabe erneut aus: `rdc machine setup server-1 --debug`.

Distributionsspezifische Ursachen (SELinux, AppArmor, Paketmanager, ein fehlendes Kernel-Modul) stehen unter [Fehlerbehebung: Distributionen](/de/docs/troubleshooting-distributions).

## Die Repository-Erstellung scheitert

- Bestätigen Sie, dass die Maschineneinrichtung abgeschlossen ist, sodass der Datastore existiert.
- Prüfen Sie den freien Plattenplatz.
- Führen Sie das Setup erneut aus, um den Rediacc-Agenten neu zu installieren, falls er fehlt.

## Dienste starten nicht

1. Prüfen Sie, ob das Rediaccfile gültiges Bash ist.
2. Prüfen Sie, ob es `renet compose --` aufruft, nicht `docker compose` ([Dienste](/de/docs/services)).
3. Prüfen Sie, ob sich die Images ziehen lassen, zum Beispiel mit `renet compose -- pull` in `up()`.
4. Lesen Sie die Container-Logs:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Permission denied

- Repository-Operationen laufen auf dem Server über `sudo`, daher muss der SSH-Benutzer es nutzen dürfen.
- Prüfen Sie die Berechtigungen des Datastore-Verzeichnisses.

## Docker-Probleme

Container im Docker des Hosts statt in dem des Repositorys, kein Netzwerk in `docker run` und ein Daemon, der nach einem Upgrade des Rediacc-Agenten scheitert, behandelt [Fehlerbehebung: Docker](/de/docs/troubleshooting-docker).

## Berechtigungsfehler bei VS Code

Ein Fehler wie `scp: ... Permission denied` bei `rdc vscode connect` stammt von Dateien, die eine Sitzung mit einer älteren Version des Rediacc-Agenten hinterlassen hat. Aktuelle Versionen reparieren die Eigentümerschaft beim Verbinden. Besteht der Fehler weiter, [starten Sie den Repository-Daemon neu](/de/docs/troubleshooting-docker) und verbinden Sie sich erneut.

## Das Terminal öffnet sich nicht

- Führen Sie Befehle inline mit `rdc term connect server-1 -c "ls -la"` aus.
- Fügen Sie `--external` hinzu, um ein eigenes Terminalfenster zu erzwingen.
- Installieren Sie unter Linux `gnome-terminal`, `xterm` oder einen anderen Terminalemulator.

## Den Support kontaktieren

Helfen diese Lösungen nicht, sendet die Seite Support im Portal (`/account/support`) eine Nachricht an das Rediacc-Team. Antworten werden innerhalb von 48 Stunden erwartet.

1. Führen Sie `rdc doctor` aus und behalten Sie die Ausgabe.
2. Wählen Sie einen Betreff: General Inquiry, Technical Support, Partnership, Disaster Recovery oder Other.
3. Beschreiben Sie das Problem mit dem Befehl, dem Fehlertext und der betroffenen Maschine.
4. Wählen Sie **Send Message**.

## Verwandte Themen

- [Überwachung](/de/docs/monitoring)
- [Fehlerbehebung: Docker](/de/docs/troubleshooting-docker)
- [Dienste](/de/docs/services)
- [Anforderungen](/de/docs/requirements)
