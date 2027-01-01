---
title: "Reaktion auf Vorfälle: untersuchen, erklären und Beweise sichern"
description: "Eine Untersuchung zu einem Repository oder einer Maschine öffnen, die Beweise verifizieren, einen Vorfall erklären, um sie einzufrieren und die Uhren für 24 Stunden und 72 Stunden zu starten, und ihn mit rdc exportieren."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: de
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# Reaktion auf Vorfälle

Dieser Workflow betrifft einen Vorfall in den eigenen Repositories eines Kunden. Er liest die Datensätze, die unter [Forensik](/de/docs/forensics) beschrieben sind. Auf den von Rediacc gehosteten Konten sind diese Datensätze geplant und noch nicht verfügbar. Vorfälle in den eigenen Systemen von Rediacc folgen der [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response).

## Zugriff

Eine Untersuchung braucht einen kostenpflichtigen Tarif und die Rolle Owner oder Admin. Beim Öffnen einer Untersuchung wird eine kürzliche erneute Authentifizierung verlangt. Die Untersuchung bleibt danach 60 Minuten offen. Jeder Aufruf wird protokolliert. Der Rediacc-Support sieht die Daten nur im Rahmen einer Freigabe, die der Kunde erteilt, die höchstens 7 Tage dauert und jederzeit widerrufen werden kann.

Lesezugriffe der CLI brauchen den Scope `forensics:read`, und Erklären und Schließen brauchen `incident:manage`. Owner und Admins erhalten beide nach einer erhöhten Browser-Genehmigung im Portal.

## Die Zeitleiste lesen

**Untersuchen** im Portal fragt zuerst nach einer App oder einem Server und nach einem Zeitraum. Die Liste markiert alle, die keine Einträge gesendet haben. Die Seite einer App und die Seite eines Servers haben eine Schaltfläche **Untersuchen**, die direkt zur jeweiligen Zeitleiste führt.

Die Seite Investigate führt ein Repository oder eine Maschine in einer Zeitleiste aus Audit-Ereignissen, Läufen, Netzwerk-Flows, Dateiöffnungen und Anomalien zusammen, für ein Zeitfenster von bis zu 31 Tagen. Eine Strecke ohne Beweise erscheint als Lückenzeile, die die Maschine und den Grund nennt. Dieselben Daten sind über die CLI verfügbar:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` und `--until` nehmen einen ISO-8601-Zeitpunkt oder eine Spanne ab jetzt zurück wie `90m`, `24h` oder `7d`. Das Standardfenster sind die letzten 24 Stunden.

## Die Beweise verifizieren

**Nachweise prüfen** berechnet die Hash-Ketten für das Fenster im Browser neu und listet jede Lücke und Bearbeitung auf. Beweise über 2 GiB sind für den Browser zu groß, verifizieren Sie sie daher aus einem Verzeichnis:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Der Befehl endet mit `1`, wenn er eine Lücke oder eine Bearbeitung findet. `--machine-key` liefert einen 64-stelligen Maschinenschlüssel von außerhalb des Verzeichnisses und lässt sich wiederholen.

## Einen Vorfall erklären

Das Erklären friert die Beweise ein: Der Vorfall wird mit seinem Zeitfenster, dem Erklärenden und dem Zeitpunkt der Kenntnis festgehalten, das Fenster wird gegen Entfernung gesperrt, das Repository wird als Snapshot mit dem Tag `incident-<id>` geforkt, und die Erfassung schaltet auf `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Drei Uhren starten bei der Kenntnis, die früher als die Erklärung angesetzt werden darf, aber nie später:

| Uhr | Fällig |
|---|---|
| Frühwarnung | 24 Stunden nach Kenntnis |
| Meldung | 72 Stunden nach Kenntnis |
| Abschlussbericht | Ein Kalendermonat nach der Meldung |

`rdc incident status [id]` zeigt jede Uhr als ausstehend, fällig innerhalb von 6 Stunden, überfällig oder erledigt.

Ein fehlgeschlagener Maschinenschritt behält den Datensatz, endet mit `1` und nennt den Befehl, der nur die fehlgeschlagenen Schritte wiederholt:

```bash
rdc incident declare mail --resume <id>
```

`--resume` behält das ursprüngliche Fenster und die Kenntnis, schließt also `--since`, `--until` und `--aware-at` aus.

## Die Beweise exportieren

```bash
rdc incident export <id> --out ./incident-evidence
```

Der Export enthält den Vorfalldatensatz, die Zeitleiste und die rohen Beweisdateien. Die Ketten werden dabei verifiziert, das Ergebnis steht in `verification.json`. Der Befehl endet mit `1`, wenn die Beweise eine Lücke oder eine Bearbeitung zeigen. Mit `--stage` schreibt er stattdessen einen signierten Bericht ([Vorfallberichte](/de/docs/incident-reports)).

## Einen Vorfall schließen

```bash
rdc incident close <id>
```

Die Sperre der Beweise endet 30 Tage nach dem Schließen.

## Verwandte Themen

- [Forensik](/de/docs/forensics)
- [Vorfallberichte](/de/docs/incident-reports)
- [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response)
