---
title: "Hub-Betrieb"
description: "Hub-Umgebungen mit Dashboard und Audit-Log überwachen und verwaiste Daten pro Benutzer bereinigen."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: de
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub-Betrieb

Diese Seite behandelt die Aufgaben des laufenden Betriebs eines Hubs: das Dashboard, das Audit-Log und die Bereinigung verwaister Benutzerdaten. Die Installation beschreibt der [Hub](/de/docs/hub).

## Dashboard

Jeder Benutzer hat ein Dashboard unter `/_hub/dashboard` auf der Hub-Domain. Es zeigt laufende Umgebungen mit Status und Vorlage, Links mit einem Klick zu jeder Route, Leerlauf-Timer sowie Plattenbelegung, Container- und Image-Anzahl pro Benutzer. Die Statistiken werden etwa alle 30 Sekunden aktualisiert.

## Audit-Log

Jedes vom Benutzer ausgelöste Container- oder Image-Ereignis auf einem Daemon pro Benutzer (create, start, stop, destroy, kill, pull, push) wird als eine JSON-Zeile an `/var/log/rediacc/hub/<user>.log` angehängt:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Das Log läuft über Checkpoint und Wiederherstellung hinweg weiter. Begrenzen Sie seine Größe mit `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Verwaiste Daten bereinigen

Data-Roots pro Benutzer sammeln sich auf lange laufenden Hosts an. Zeigen Sie zuerst die Vorschau und entfernen Sie dann jene, deren Daemon verschwunden ist und die älter als der Schwellenwert sind (standardmäßig 30 Tage):

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Um es täglich auszuführen, planen Sie den Befehl mit einem systemd-Timer (`OnCalendar=daily`, `Persistent=true`), dessen Dienst den zweiten Befehl ausführt.

## Die Umgebung eines Benutzers stoppen

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Verwandte Themen

- [Hub](/de/docs/hub)
- [Hub-Konfiguration](/de/docs/hub-configuration)
- [Hub-OAuth](/de/docs/hub-oauth)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
