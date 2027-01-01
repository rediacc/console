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
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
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

Das Log läuft weiter, wenn ein Container entfernt und ein neuer angelegt wird. Begrenzen Sie seine Größe mit `logrotate`:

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

Data-Roots pro Benutzer sammeln sich auf lange laufenden Hosts an. Zeigen Sie zuerst die Vorschau und entfernen Sie dann jene, deren Daemon verschwunden ist und die älter als der Schwellenwert sind (standardmäßig 30 Tage). Die darin enthaltenen Images werden ebenfalls entfernt:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Um es täglich auszuführen, planen Sie den zweiten Befehl mit dem Scheduler des Hosts ein, etwa mit cron. `--max-age` akzeptiert Stunden, Tage oder Wochen, etwa `12h`, `30d` oder `2w`, aber nicht `0`.

## Die Umgebung eines Benutzers stoppen

Das [Dashboard](#dashboard) hat bei jeder Umgebung eine Schaltfläche **Stop**. Benutzer stoppen ihre eigene. Ein Administrator sieht alle Umgebungen und kann jede stoppen. Das Stoppen beendet die laufenden Prozesse. Der Workspace und der Home-Ordner bleiben erhalten, außer im [flüchtigen Modus](/de/docs/hub-configuration#ephemeral-mode).

Um Administratoren zu benennen, setzen Sie `HUB_ADMIN_USERS` in `hub/.env` auf deren Benutzernamen, durch Kommas getrennt, und starten Sie den Hub auf der Maschine neu:

```bash
sudo systemctl restart rediacc-hub
```

Der Neustart stoppt die Umgebungen nicht, und die Benutzer bleiben angemeldet.

Root kann auch auf der Maschine des Hubs arbeiten, ohne Anmeldung. Wenn der Hub auf einem anderen Port als 7112 lauscht, ergänzen Sie `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Das Entfernen eines Benutzers beim Anbieter wirkt erst bei der nächsten Anmeldung. `signout` beendet den Zugriff sofort und schließt offene Terminals, aber die Umgebung läuft weiter bis `stop` oder bis zum Leerlauf-Timeout. Melden Sie einen Benutzer vor dem Stoppen ab, denn die nächste Anfrage eines angemeldeten Benutzers startet die Umgebung erneut.

`HUB_ADMIN_USERS`, die drei Befehle und `--max-age` in Tagen oder Wochen benötigen einen Rediacc-Agenten, der neuer als 4.0.1 ist. `rdc machine setup <machine>` aktualisiert ihn.

## Verwandte Themen

- [Hub](/de/docs/hub)
- [Hub-Konfiguration](/de/docs/hub-configuration)
- [Hub-OAuth](/de/docs/hub-oauth)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
