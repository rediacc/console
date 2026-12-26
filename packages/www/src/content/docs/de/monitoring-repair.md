---
title: "Überwachung: Reparatur"
description: "Die sicheren Lösungen für Befunde zu Maschinen und Repositories anwenden, ein Wartungsfenster festlegen und ACME-Challenge-Kollisionen beheben."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: de
sourceHash: "c839e2225723c3cc"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Überwachung: Reparatur

`rdc machine health` meldet nur. `rdc machine repair` handelt bei Befunden mit einer sicheren Lösung und prüft die Maschine danach erneut. Jede Lösung bestätigt zuerst, dass ihr Befund noch besteht, sodass ein zweiter Lauf meldet, dass nichts zu tun ist.

## Eine Reparatur ausführen

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Führen Sie mit `--dry-run` aus, um aufzulisten, was laufen würde.
2. Führen Sie ohne es aus, um die standardmäßig erlaubten Lösungen anzuwenden.
3. Lesen Sie die erneute Prüfung am Ende. Der Exit-Code ist `0`, wenn nichts übrig bleibt, `1`, wenn Warnungen oder nur vom Operator zu behandelnde Punkte bleiben, und `2`, wenn ein Fehler oder kritischer Befund bleibt oder eine Lösung fehlgeschlagen ist. Die Reparatur endet nie mit `3`.

Jede Aktion wird im Journal der Maschine unter dem Tag `rediacc-repair` festgehalten und im Array `actions` von `--output json` aufgeführt.

## Lösungsklassen

| Klasse | Verhalten |
|---|---|
| `auto-safe` | Läuft standardmäßig |
| `auto-with-backup` | Läuft nur mit `--with-backup`, nach einem erfolgreichen Snapshot, ein fehlgeschlagener Snapshot bricht die Lösung ab |
| `operator-only` | Läuft nie. Der Befehl gibt aus, was von Hand auszuführen ist |

Alles, was benannte Daten löscht oder Geld ausgibt, ist `operator-only`.

| Befund | Lösung |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, dann gestoppte Container, hängende Volumes und ungenutzte Images bereinigen |
| `container.unhealthy`, `container.restart-loop` | Den Container neu starten |
| Ein Rediacc-Dienst führt noch eine ersetzte Version aus (der Code endet auf `.binary.replaced`) | Die betroffenen Repository-Dienste neu starten (nur im Wartungsfenster) |
| `cert.expiry.near` | Den Proxy neu starten, damit er die Erneuerung erneut versucht |
| `acme.challenge.cname-shared` | Einen ACME-Anker-Eintrag hinzufügen (unten) |
| `repo.health.warning`, `repo.health.error` | Das `repair()` des Repositorys ausführen |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Als auszuführender Befehl ausgegeben |

Befunde ohne Lösung, etwa SMART-Fehler, Temperatur, Speicher und eine fehlgeschlagene Backup-Verifizierung, werden nur gemeldet. Die Bereinigung berührt nie die Hub-Benutzerverzeichnisse.

## Wartungsfenster

Einige Lösungen laufen nur innerhalb des Wartungsfensters der Maschine, geschrieben `HH:MM-HH:MM` in UTC (es kann über Mitternacht reichen). Eine Maschine ohne Fenster führt sie nie von selbst aus.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` führt Lösungen, die nur im Fenster laufen, von Hand aus.

## Repository-Reparatur

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Der Befehl führt die `repair()`-Funktionen aus, die ein Rediaccfile deklariert ([Dienste](/de/docs/services)), mit denselben Klassen. Ein `repair()` ohne Deklaration ist `operator-only` und läuft nur nach einer Abfrage oder mit `--yes`. Danach wird der Zustand erneut geprüft, und der Exit-Code folgt der letzten Stufe: `0` ok oder keine Prüfung, `1` Warnung, `2` Fehler oder eine fehlgeschlagene Reparatur.

## ACME-Challenge-Kollisionen

Ein Wildcard-DNS-Eintrag, der ein CNAME ist, lässt jeden Namen `_acme-challenge.<host>` ihm folgen, sodass Zertifikatserneuerungen kollidieren. Die Lösung fügt an jedem kollidierenden Namen einen TXT-Eintrag mit dem Wert `rediacc-acme-anchor` hinzu, mit dem Cloudflare-Token des Proxys, und startet dann den Proxy neu. Vorhandene Einträge werden nie geändert. Sie läuft auch bei `rdc machine infra push`.

Bei einer beabsichtigten Delegierung, etwa wenn `_acme-challenge.mail.example.com` auf eine andere Zone zeigt, tragen Sie den Zertifikatsnamen in `ACME_DELEGATED_NAMES` in der `config.env` des Proxys ein. Aufgeführte Namen werden nie verankert oder gemeldet. Ohne ein nutzbares Cloudflare-Token bleibt der Befund bei einer Delegierung `operator-only`. Kann die Prüfung einen Namen nicht auflösen, meldet sie `acme.challenge.unknown` als Warnung.

## Verwandte Themen

- [Überwachung](/de/docs/monitoring)
- [Dienste](/de/docs/services)
- [Repositories](/de/docs/repositories)
