---
title: "Dienst-Netzwerk"
description: "Wie Dienste eigene IP-Adressen erhalten, wie Container einander über den Namen erreichen und wie sich Neustart-Richtlinien verhalten."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: de
sourceHash: "3cc17f5ccb1ce400"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Dienst-Netzwerk

Jedes Repository erhält einen eigenen privaten Adressbereich, und jeder Dienst erhält darin eine eigene Adresse. Dienste in verschiedenen Repositories können dieselben Ports ohne Konflikte nutzen und einander nicht erreichen. Wie Dienste über den Reverse-Proxy freigegeben werden, beschreibt [Netzwerk](/de/docs/networking).

## Die Dienstzuordnung

`.rediacc.json` in der Wurzel des Repositorys ordnet jeden Dienstnamen einem **Slot** zu, und jeder Slot ist eine Adresse im Bereich des Repositorys:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Die Datei muss nicht von Hand geschrieben werden. `rdc repo up` durchsucht jedes Verzeichnis mit einem Rediaccfile nach einer Compose-Datei (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` oder `compose.yaml`), fügt neue Dienste im nächsten freien Slot hinzu und speichert das Ergebnis.

Ein Repository hält bis zu 61 Dienste (Slots 0 bis 60). Ein Slot behält seine Adresse über die gesamte Lebensdauer des Repositorys, ändern Sie die Slot-Zuweisungen nach dem Deployment daher nicht.

Jede Adresse wird als `{SERVICE}_IP` an das Rediaccfile exportiert, mit dem Namen in Großbuchstaben und Bindestrichen als Unterstrichen: `listmonk-app` wird zu `LISTMONK_APP_IP`.

## Die Dienste in Compose nutzen

`renet compose`, der Befehl, mit dem ein Rediaccfile Dienste startet, setzt bei jedem Dienst Host-Netzwerk. Fügen Sie `network_mode: host` nicht von Hand hinzu. Ein Dienst kann an `0.0.0.0` oder `localhost` binden und landet trotzdem auf seiner eigenen Adresse. Um sich mit einem anderen Dienst zu verbinden, nutzen Sie seinen **Dienstnamen**, der zur richtigen Adresse aufgelöst wird, auch bei Forks.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Setzen Sie `${POSTGRES_IP}` nicht in Verbindungszeichenfolgen, die in Datenbanken oder Konfigurationsdateien gespeichert sind. Das brennt eine rohe IP ein, bricht die Fork-Isolation und besteht die Validierung nicht.

Forks erhalten Routen unter der Subdomain des Originals, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Eigene Domains werden bei Forks übersprungen.

## Neustart-Richtlinien

`restart: always`, `unless-stopped` und `on-failure` lassen sich bedenkenlos in Compose behalten. Rediacc ersetzt sie bei den laufenden Containern durch `restart: no`, sodass der eigene Neustart von Docker bei Checkpoint und Wiederherstellung keinen Container aus einem veralteten Zustand fortsetzen kann. Der ursprüngliche Wert wird in `.rediacc.json` unter `services.<name>.restart_policy` gespeichert, und ein Watchdog auf Maschinenebene startet gestoppte Container entsprechend neu.

- Der Watchdog wartet nach einem Stopp 30 Sekunden, um nicht gegen einen Operator zu arbeiten, der gerade `docker stop` ausgeführt hat.
- `on-failure` startet nur nach einem Exit ungleich null neu. Ein sauberer Stopp (Exit 0) ist kein Fehler und bleibt gestoppt.
- Container, die für ein Cold-Backup absichtlich gestoppt wurden, werden danach unabhängig von ihrer Richtlinie neu gestartet.
- `docker inspect` zeigt immer `no`. Die gespeicherte Richtlinie in `.rediacc.json` ist die tatsächliche Absicht.
- Eine veraltete gespeicherte Richtlinie wird korrigiert, indem Sie `rdc repo up` erneut ausführen, was den Container neu anlegt.

## Bridge-Netzwerk ist aus

Der Docker-Daemon eines Repositorys hat kein Bridge-Netzwerk. Ein einfaches `docker run <image>` in einer Repository-Shell startet, aber der Container hat kein DNS und keinen ausgehenden Zugriff, weil er sonst die Isolation zwischen Repositories umgehen würde. Nutzen Sie für Dienste `renet compose`. Übergeben Sie für Ad-hoc-Debugging `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Verwandte Themen

- [Dienste](/de/docs/services)
- [Netzwerk](/de/docs/networking)
- [Backup und Wiederherstellung](/de/docs/backup-restore)
