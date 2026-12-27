---
title: "Compose-Dateien migrieren"
description: "Eine docker-compose.yml für ein Rediacc-Repository anpassen: Host-Netzwerk, Dienstnamen und automatisches Binden."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: de
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Compose-Dateien migrieren

Jedes Repository betreibt einen eigenen Docker-Daemon, und jeder seiner Dienste erhält eine eigene Adresse. Eine Compose-Datei, die für gewöhnliches Docker geschrieben wurde, braucht ein paar Streichungen, bevor sie unter `renet compose` läuft, dem Befehl des Rediacc-Agenten, der die Dienste startet. Hinzugefügt werden muss nichts.
`rdc repo import-check` listet die Änderungen auf, die eine Compose-Datei braucht, geprüft anhand der Regeln, die ein Repository anwendet. Siehe [Zuerst die App prüfen](/de/docs/migration#check-the-app-first).

## Vorher und nachher

Herkömmliche Datei:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Repository-Datei:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Was sich ändert

1. **Entfernen Sie `ports:`-Zuordnungen.** Host-Netzwerk ignoriert sie. Um einen Dienst über HTTP freizugeben, fügen Sie das Label `rediacc.service_port` hinzu. Die TCP- und UDP-Weiterleitung nutzt `rediacc.tcp_ports` und `rediacc.udp_ports`.
2. **Entfernen Sie `network_mode`.** `renet compose` setzt bei jedem Dienst Host-Netzwerk.
3. **Behalten Sie Neustart-Richtlinien.** Sie werden automatisch behandelt, und gestoppte Container werden von einem Watchdog wiederhergestellt.
4. **Verbinden Sie über den Dienstnamen.** Jeder Dienstname löst innerhalb des Repositorys zur richtigen Adresse auf, zum Beispiel `postgres` oder `redis`. Rohe IPs in Verbindungszeichenfolgen, besonders solche, die in Datenbanken oder Konfigurationsdateien gespeichert sind, brechen die Fork-Isolation. Namen werden in jedem Fork richtig aufgelöst.
5. **Lassen Sie das Binden in Ruhe.** Ein Dienst kann auf `0.0.0.0` oder `localhost` lauschen und landet trotzdem auf seiner eigenen Adresse. Portkonflikte zwischen Repositories können nicht auftreten.

Die Adresse eines Dienstes steht auch als `{SERVICE}_IP` zur Verfügung: der Dienstname in Großbuchstaben, Bindestriche durch Unterstriche ersetzt. Aus dem Dienst `listmonk-app` wird `LISTMONK_APP_IP`. Ein ausdrückliches Binden daran ist optional.

## Blockierte Einstellungen

`privileged: true`, `pid: host`, `ipc: host` und Host-Bind-Mounts auf Systempfade werden abgelehnt. Setzen Sie nicht die Labels, die `renet compose` einfügt, etwa `rediacc.service_ip`. Die von Hand zu setzenden Labels sind unter [Routing-Labels](/de/docs/networking-labels) aufgeführt.

## Das Ergebnis prüfen

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Verhält sich ein Dienst falsch, prüfen Sie, dass er über `renet compose` und nicht über `docker compose` gestartet wurde.

## Verwandte Themen

- [Migrationsleitfaden](/de/docs/migration)
- [Dienste](/de/docs/services-networking) zur Adressvergabe
- [Netzwerk](/de/docs/networking) zu Routen und Domains
- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
