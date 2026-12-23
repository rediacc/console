---
title: "Bereinigung"
description: "Verwaiste Datastore-Artefakte, unbekannte Repository-Images und Überbleibsel der lokalen Config entfernen, um Plattenplatz freizugeben und den Zustand konsistent zu halten."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: de
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Bereinigung

Die Bereinigung entfernt Zustand, der keiner lebenden Ressource mehr entspricht. Zwei Befehle decken zwei Bereiche ab, und jeder läuft ohne den anderen. Beide wenden Änderungen standardmäßig an, führen Sie also zuerst `--dry-run` aus.

| Befehl | Bereinigt |
|---|---|
| `rdc machine prune <machine>` | Datastore-Artefakte auf der Maschine und optional verwaiste oder unbekannte Repository-Images |
| `rdc config prune` | Überbleibsel in der lokalen Config: Zertifikats-Cache, abgelaufene Archive, hängende Referenzen |

Snapshots im Chunk-Store werden hier nicht bereinigt. Der Server bereinigt sie nach einer [Aufbewahrungsrichtlinie](/de/docs/backup-restore-retention). Um Platz in lebenden Repositories freizugeben, nutzen Sie [`rdc repo trim`](/de/docs/repositories-storage#reclaim-space-with-trim).

## Maschinen-Bereinigung

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Der Basislauf bereinigt, was gelöschte Repositories zurücklassen: leere Mount-Verzeichnisse, veraltete Lock-Dateien, Snapshots abgebrochener Backup-Läufe, verwaiste VS-Code-Sandboxes, verwaiste Firewall-Chains und verwaiste SSH-Einträge in `authorized_keys` von Repositories, die nicht mehr aktiv sind. Manche Kategorien legen andere frei, sodass ein zweiter Lauf die Kaskade erfasst. Ein sauberer Datastore beendet den Dry-Run mit `No orphaned resources found. Datastore is clean.`

### Repository-Images löschen

Zwei Opt-in-Flags löschen auch Repository-Images. Beide prüfen zuerst: Ein Repository, das auf der Maschine eingebunden ist oder läuft, wird gemeldet und übersprungen, und `--force-delete-mounted` überschreibt das.

- `--orphaned-repos` ist grob. Es löscht jedes Image, das in allen Config-Dateien unter `~/.config/rediacc/` fehlt, auch Forks, die von anderen Werkzeugen erstellt wurden.
- `--prune-unknown` ist chirurgisch und die Wahl für die routinemäßige Bereinigung. Es löscht nur Images, die in keiner Config stehen und im State-Mirror der Maschine keine Fork-Markierung tragen.

### Phase 3: `--prune-unknown` (chirurgisch)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repositories, die angelegt wurden, bevor es den State-Mirror gab, und seither nicht erneut eingebunden wurden, erscheinen in `rdc repo list -m` als `unknown`, was auch immer sie sind. Prüfen Sie den Dry-Run, bevor Sie löschen.

## Config-Bereinigung

`rdc config prune` arbeitet nur an der lokalen Config-Datei, ohne SSH. Es bereinigt drei Bereiche:

1. **Einträge im Zertifikats-Cache**, deren Repository, Maschine oder GUID nicht mehr in der Config steht.
2. **Abgelaufene archivierte Repositories**, die vor mehr als 90 Tagen gelöscht wurden. Jüngere Einträge bleiben erhalten und werden mit den verbleibenden Tagen gemeldet, denn jeder enthält den Datenträgerschlüssel, der die Backups seines Repositorys öffnet.
3. **Hängende Referenzen**: eine Maschine, die an eine nicht mehr existierende Strategie gebunden ist, und Strategiefilter, die ein nicht mehr existierendes Repository nennen.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flag | Wirkung |
|------|--------|
| `--purge-archived` | Jedes archivierte Repository samt Datenträgerschlüssel löschen, unabhängig von der Kulanzfrist. Backups dieser Repositorys lassen sich danach nicht mehr öffnen. Fragt vorher nach, Agenten werden abgewiesen |
| `--orphan-repos` | Repository-Einträge entfernen, die auf keiner Maschine liegen. Ihre Credentials gehen dauerhaft verloren, führen Sie daher zuerst `rdc config reconcile` aus |
| `--gone-machine-repos` | Einträge archivieren, die auf einer Maschine liegen, die nicht mehr in der Config steht. Wählt nur diesen Bereich |

Aktive Ressourcen, Credentials, der Account-Block und Known Hosts werden nie berührt.

## Migration: Backfill des State-Mirrors

Der Mirror hinter `--prune-unknown` wird beim Forken und bei jedem Speichern des Repository-Zustands geschrieben, daher hat ein nie wieder eingebundenes Legacy-Repository keinen. Das Nachfüllen ist eine Aufgabe des Operators auf der Maschine: `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`.

## Sicherheit

- **Mehrere Configs.** `--orphaned-repos` liest jede Config-Datei, sodass ein Repository in `production.json` eine Bereinigung gegen `staging.json` übersteht. Eine veraltete Config verliert diesen Schutz.
- **Archivierte Einträge.** Ein Repository, das mit `--archive-config` entfernt wurde, lässt sich 90 Tage lang mit `rdc repo admin archive restore <guid>` wiederherstellen, so lange bleiben auch seine Backups erhalten. Danach löschen beide Bereinigungsbefehle den Eintrag.
- **Kulanzfrist für Images.** `rdc machine prune --orphaned-repos` lässt das Image eines archivierten Repositorys 7 Tage auf der Maschine. `--grace-days` hat Vorrang vor `defaults.pruneGraceDays`, das Vorrang vor 7 hat. Den Standard setzen Sie mit `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Die 90 Tage verkürzt das nicht.

## Verwandte Themen

- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention)
- [Repositories](/de/docs/repositories)
- [Backup-Download](/de/docs/backup-download)
