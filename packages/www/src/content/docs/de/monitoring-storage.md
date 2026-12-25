---
title: "Überwachung: Speicherzustand und Scrub"
description: "Den Speicherzustandsbericht zu Kontingent, geteiltem und rückholbarem Platz lesen und den wöchentlichen Integritäts-Scrub des Datastores prüfen."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: de
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Überwachung: Speicherzustand und Scrub

Ein Repository belegt nur so viel Platte, wie es Daten enthält, und Forks teilen unveränderte Daten mit ihrem Original. Der Speicherzustandsbericht zeigt, was jedes Repository den Pool tatsächlich kostet, und der wöchentliche Scrub erkennt stille Beschädigung.

## Speicherzustandsbericht

```bash
rdc machine status server-1 --storage-health
```

| Spalte | Bedeutung |
|---|---|
| Quota | Maximale Größe, auf die das Repository wachsen kann |
| Allocated | Was das Repository jetzt im Pool belegt |
| Unique | Daten, die nur diesem Repository gehören |
| Shared | Daten, die mit Forks und anderen verwandten Repositories geteilt werden |
| Reclaimable | Belegter Platz, der nicht mehr genutzt wird, [`rdc repo trim`](/de/docs/repositories-storage#reclaim-space-with-trim) gibt ihn zurück. `-`, wenn ausgehängt |
| Discards | Ob im Repository freigegebener Platz an den Pool zurückgeht |
| Divergence | Anteil des Repositorys, der nur ihm gehört |
| Frag | Fragmentierungswert, nur zur Information |

Kontingent und Belegung weichen absichtlich voneinander ab. Ein Repository mit 20 GB Kontingent, das 6 GB speichert, kostet den Pool etwa 6 GB, sodass das Gesamtkontingent die Pool-Größe übersteigen kann.

Unter der Tabelle zeigt eine Pool-Zusammenfassung den Füllstand und wie viel Platz Backup-Snapshots festhalten. Während ein Backup läuft, verweist sein Snapshot weiter auf gemeinsame Daten, sodass Löschungen und Trims bis zum Ende des Zyklus weniger Platz freigeben. Veraltete Snapshots abgebrochener Backups werden automatisch entfernt oder mit `rdc machine prune`. Eine zweite Zusammenfassung nennt die virtuelle Größe, eindeutige Daten, geteilte Daten und die Effizienz. Eine Effizienz nahe 100 % ist bei vielen Forks eines Originals normal.

Der Scan dauert 5 bis 15 Sekunden.

### Zur Fragmentierung

Die Spalte Frag liest sich bei Datenbank- und Container-Workloads hoch und sagt auf SSDs nichts über die Lesegeschwindigkeit voraus. Einen Defragmentierungsbefehl gibt es bewusst nicht: Das Defragmentieren würde verhindern, dass Forks und Snapshots Daten teilen, und kann die Pool-Belegung aufblähen.

## Wöchentlicher Scrub

Jede Maschine führt wöchentlich einen Integritäts-Scrub ihres Datastores aus, sonntags um 02:00 Uhr Maschinenzeit mit einer zufälligen Verzögerung von bis zu einer Stunde, mit E/A-Priorität im Leerlauf. Rechnen Sie auf SSD mit etwa 8 Minuten pro 100 GB. Der Zeitplan wird automatisch eingerichtet, wenn der Rediacc-Agent installiert oder aktualisiert wird.

Das letzte Ergebnis erscheint als `scrub_status` in `rdc machine status server-1 --system --output json`.

| Status | Bedeutung |
|---|---|
| `ok` | Der letzte Scrub fand keine Fehler |
| `never_run` | Der Scrub ist geplant, lief aber noch nicht |
| `overdue` | Der letzte Scrub liegt über 14 Tage zurück |
| `errors_found` | Prüfsummenabweichungen, siehe `total_errors` und `uncorrectable` |
| `failed` | Der Scrub endete mit einem Fehler |

Nicht korrigierbare Blöcke lassen sich nicht reparieren, da ein Datastore auf einer einzelnen Platte keine zweite Kopie hält. Stellen Sie das betroffene Repository aus dem letzten Backup wieder her ([Backup und Wiederherstellung](/de/docs/backup-restore)).

### Jetzt einen Scrub ausführen

Nach einem Stromausfall oder einer Plattenmigration:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Der Befehl endet, wenn der Scrub fertig ist, und gibt kein Ergebnis aus. Lesen Sie das Ergebnis in `scrub_status`.

## Verwandte Themen

- [Überwachung](/de/docs/monitoring)
- [Repositories](/de/docs/repositories)
- [Limits](/de/docs/limits)
