---
title: "Überwachung"
description: "Zustand von Maschinen und Repositories, Container, Dienste und Speicher prüfen und Diagnosen über die CLI ausführen."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: de
sourceHash: "a9d0d8c631051be2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Überwachung

Die CLI meldet den Zustand einer Maschine, ihrer Repositories, Container und Dienste sowie der lokalen Umgebung. Jede Prüfung ist schreibgeschützt und liefert einen Exit-Code, sodass dieselben Befehle von Hand und in der CI funktionieren.

## Maschinenzustand

```bash
rdc machine health server-1
```

Der Bericht deckt Systemressourcen, Container, systemd-Dienste, Plattenzustand, Repository-Mounts und -Belegung, Backups, Lizenzen, veraltete Prozesse des Rediacc-Agenten, den Repository-Zustand und Proxy-Zertifikate ab. Jeder Befund hat einen Code, einen Schweregrad (`info`, `warning`, `error` oder `critical`), ein Subjekt und ein Detail. Befunde mit einer sicheren Lösung tragen zusätzlich ein `fix`.

| Exit-Code | Bedeutung |
|---|---|
| `0` | Kein Befund |
| `1` | Warnung |
| `2` | Fehler |
| `3` | Kritisch: eine ausfallende Platte oder ein Container oder Dienst in einer Neustartschleife |

Fügen Sie `--output json` für den vollständigen Bericht hinzu, einschließlich `findings` und eines Eintrags `repo_health` pro Repository.

Zertifikate, die weniger als 21 Tage vor dem Ablauf stehen, lösen `cert.expiry.near` aus (eine Warnung, unter 7 Tagen ein Fehler). Der Proxy erneuert 30 Tage vorher, ein Alarm bedeutet also, dass die Erneuerung seit Tagen fehlschlägt. `acme.challenge.cname-shared` markiert DNS-Einträge, die Erneuerungen kollidieren lassen. Beides behebt die [Reparatur](/de/docs/monitoring-repair).

## Repository-Zustand

Ein Rediaccfile kann eine Funktion `health()` definieren: Exit `0` ist ok, `1` eine Warnung und `2` ein Fehler ([Dienste](/de/docs/services)).

```bash
rdc repo health my-app@server-1
```

Ein Repository ohne `health()`-Prüfung gibt **no check** aus und endet mit `0`, es wird nie als gesund gemeldet. Eine Prüfung, die in einen Timeout läuft, beendet wird oder die Maschine nicht erreicht, ist ein Fehler. `rdc machine health` führt die Prüfung jedes eingebundenen Repositorys aus und führt die schlechteste Stufe in den eigenen Exit-Code ein.

## Container, Dienste und Repositories

`rdc machine status` nimmt pro Ansicht ein Flag. Jede Ansicht akzeptiert `--output json`.

| Befehl | Zeigt |
|---|---|
| `rdc machine status server-1` | Host, Speicher, Platte, Datastore und Übersicht pro Repository |
| `rdc machine status server-1 --containers` | Container-Zustand, Gesundheit, CPU, Speicher und zugehöriges Repository |
| `rdc machine status server-1 --services` | systemd-Units, Zustand und Neustartzähler |
| `rdc machine status server-1 --repositories` | Größe, Mount-Zustand, Docker-Daemon, Container und Plattenbelegung |

`--health-check` ergänzt aktive Container-Prüfungen. `--stability-check` markiert fehlgeschlagene Units und Units mit mehr als 3 Neustarts. `--search <text>` filtert Repositories nach Name oder Mount-Pfad.

## Speicherzustand

`rdc machine status server-1 --storage-health` meldet Kontingent, Belegung, eindeutige und geteilte Daten sowie rückholbaren Platz pro Repository, dazu eine Pool-Zusammenfassung. Siehe [Speicherzustand und Scrub](/de/docs/monitoring-storage).

## Reparatur

`rdc machine repair` wendet die sicheren Lösungen für Zustandsbefunde an und prüft erneut. Klassen, Wartungsfenster, Repository-Reparatur und der ACME-Anker stehen unter [Reparatur](/de/docs/monitoring-repair).

## Diagnose

```bash
rdc doctor
```

`rdc doctor` prüft die CLI, Node.js, den Rediacc-Agenten, Docker, die aktive Config, den SSH-Schlüssel und die Unterstützung für lokale virtuelle Maschinen. Jede Prüfung meldet OK, Warning oder Error, und der Exit-Code ist entsprechend `0`, `1` oder `2`. Führen Sie es zuerst aus, wenn etwas fehlschlägt.

## Dienstbereitschaft bei Deployments

Bei `repo up` werden Dienste, die Docker als gesund meldet, sofort als bereit angesehen. Andere HTTP-Dienste werden bis zu 15 Sekunden lang per TCP geprüft. Ein [Docker-Healthcheck](https://docs.docker.com/reference/dockerfile/#healthcheck) bei langsam startenden Diensten gibt Deployments ein klares Bereitschaftssignal.

## Verwandte Themen

- [Überwachung: Reparatur](/de/docs/monitoring-repair)
- [Überwachung: Speicherzustand und Scrub](/de/docs/monitoring-storage)
- [Fehlerbehebung](/de/docs/troubleshooting)
- [Dienste](/de/docs/services)
- [SIEM-Integration](/de/docs/siem-integration)
