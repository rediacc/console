---
title: "Regeln von Rediacc"
description: "Die Konventionen, die eine Anwendung befolgen muss, um in einem Rediacc-Repository zu laufen: Rediaccfile, Compose, Deployment und häufige Fehler."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: de
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Regeln von Rediacc

Jedes Repository läuft in einer isolierten Umgebung mit eigenem Docker-Daemon, einem verschlüsselten Volume und einem eigenen Adressbereich. Eine Anwendung, die die Regeln dieser Seite befolgt, läuft dort unverändert. Netzwerk, Speicher, Live-Migration und Sicherheit haben eigene Seiten.

## Rediaccfile

- Jedes Repository braucht ein `Rediaccfile`, ein Bash-Skript mit Lifecycle-Funktionen.
- `up()` startet die Dienste und `down()` stoppt sie. `info()` ist optional und meldet den Status.
- Die Datei wird per Source eingelesen und kann daher Shell-Variablen ebenso nutzen wie Umgebungsvariablen.

| Variable | Beschreibung |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Wurzel des eingebundenen Repositorys |
| `REDIACC_NETWORK_ID` | Kennung der isolierten Umgebung des Repositorys |
| `REDIACC_REPOSITORY` | Repository-GUID |
| `{SVCNAME}_IP` | Adresse eines Dienstes, mit dem Dienstnamen in Großbuchstaben |

Minimales Beispiel:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Nutzen Sie `renet compose`, nie `docker compose`.** Es ist der Befehl des Rediacc-Agenten auf der Maschine und wendet Netzwerkisolation, Host-Netzwerk, Adressen pro Dienst und Dienst-Labels an.
- **Setzen Sie kein `network_mode`.** Host-Netzwerk wird bei jedem Dienst erzwungen.
- **Setzen Sie nicht die Labels, die `renet compose` einfügt**, etwa `rediacc.service_ip`. Die von Hand zu setzenden Labels sind unter [Routing-Labels](/de/docs/networking-labels) aufgeführt.
- **`ports:`-Zuordnungen werden ignoriert.** Fügen Sie `rediacc.service_port` für eine HTTP-Route hinzu (ein Dienst ohne es erhält keine) und `rediacc.tcp_ports` oder `rediacc.udp_ports`, um andere Ports weiterzuleiten.
- **Starten Sie Dienste nicht mit einem einfachen `docker run`.** Ein solcher Container wird entfernt, wenn die Maschine neu startet oder das Repository gestoppt wird, samt allem, was er außerhalb eines Volumes geschrieben hat. Compose-Dienste, die `up()` startet, werden beim nächsten Start neu angelegt.
- **Neustart-Richtlinien sind sicher.** Sie werden automatisch verwaltet, und gestoppte Container werden wiederhergestellt.
- **Gefährliche Einstellungen werden abgelehnt.** `privileged: true`, `pid: host`, `ipc: host` und Host-Bind-Mounts auf Systempfade scheitern, in Compose und in der Docker-API.

In jedem Container enthält `SERVICE_IP` seine eigene Adresse und `REDIACC_NETWORK_ID` die Kennung der Umgebung des Repositorys.

## Deployment

| Befehl | Wirkung |
|---------|--------|
| `rdc repo up` | Bindet das Volume bei Bedarf ein und führt dann `up()` aus |
| `rdc repo down` | Führt `down()` aus; `--unmount` stoppt zusätzlich das Docker der App und sperrt das Volume |
| `rdc repo fork` | Erstellt eine isolierte Kopie mit eigener GUID und Umgebung, bei jeder Größe in Sekunden bereit, weil sie unveränderte Daten mit dem Original teilt |
| `rdc repo promote <fork>` | Ersetzt die Daten des Originals durch die des Forks und behält dessen Identität, die alten Daten bleiben als Backup-Fork, und `promote` darauf macht es rückgängig |

Nach einem Deployment geben `repo up` und `repo fork --up` das URL-Muster für jeden Dienst aus, der mit `rediacc.service_port` gelabelt ist. Routen werden einige Sekunden später aktiv. Eine Warnung „Proxy is not running“ in Entwicklungsumgebungen dient nur der Information.

Einen getesteten Fork zu übernehmen ist der sichere Upgrade-Weg: forken, den Fork upgraden, verifizieren, dann promoten.

## Häufige Fehler

| Fehler | Stattdessen |
|---------|-------------|
| `docker compose` im Rediaccfile | `renet compose` |
| `privileged: true` | Nicht nötig. Ein Dienst fordert einzelne Capabilities mit einem [Label oder `cap_add`](/de/docs/services-privileges#capability-labels) an |
| Rohe IPs in gespeicherter Konfiguration | Dienstnamen, die in jedem Fork richtig aufgelöst werden |
| `rdc term connect -c`, um einen fehlschlagenden Befehl zu umgehen | Den Fehler mit `rdc feedback report` melden |
| Überbleibsel nach einem Legacy-Löschen | `rdc machine prune <machine>` |

## Verwandte Themen

- [Netzwerkregeln](/de/docs/rules-of-rediacc-networking) zu Adressen, Routen und Speicher
- [Regeln für die Live-Migration](/de/docs/rules-of-rediacc-criu) zu Checkpoint und Wiederherstellung
- [Sicherheitsregeln](/de/docs/rules-of-rediacc-security) zu Verschlüsselung, Sandbox und Host-Richtlinien
- [Dienste](/de/docs/services)
- [Migrationsleitfaden](/de/docs/migration)
