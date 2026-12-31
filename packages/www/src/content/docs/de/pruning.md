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
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Bereinigung

Die Bereinigung entfernt Zustand, der keiner lebenden Ressource mehr entspricht. Zwei Befehle decken zwei Bereiche ab, und jeder läuft ohne den anderen. Beide wenden Änderungen standardmäßig an, führen Sie also zuerst `--dry-run` aus. Ein Dry-Run schreibt nichts, weder auf der Maschine noch in der Config.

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

- `--orphaned-repos` ist grob. Es löscht jedes Image, das keine Config-Datei unter `~/.config/rediacc/` nennt, auch Forks, die von anderen Werkzeugen erstellt wurden.
- `--prune-unknown` ist chirurgisch und die Wahl für die routinemäßige Bereinigung. Es löscht nur Images, die in keiner dieser Config-Dateien stehen und im State-Mirror der Maschine keine Fork-Markierung tragen.

Ein Image, das eine Config nennt, wird nie gelöscht, und auch nicht das Image, von dem ein konfigurierter Fork abstammt. Um ein solches Eltern-Image zu entfernen, löschen Sie zuerst seine Forks: Der Lauf nennt sie. Das Image eines gelöschten Repositorys wird nur auf der Maschine entfernt, auf der es gelöscht wurde. Auf einer anderen Maschine bleibt es, ganz gleich, was `--force` oder `--grace-days` sagen, und der Lauf nennt den Befehl, der es dort löscht: `rdc repo admin orphan delete <guid>@<machine>`. Dasselbe gilt, wenn der archivierte Eintrag nicht angibt, wo das Repository gelöscht wurde. `--force` beendet nur die Kulanzfrist archivierter Images. Es überspringt keine Rückfrage. Von einer Config, die auf dem Account-Server gespeichert ist, werden sowohl die Kopie des Servers als auch die lokale Datei gelesen, sodass auch eine noch nicht hochgeladene lokale Änderung zählt. Eine Config, die sich nicht lesen lässt, führt dazu, dass der Lauf abgelehnt wird, auch mit `--force`, und der Befehl endet mit einem Wert ungleich null.

Unmittelbar vor jedem Löschen werden die Maschine und jede Config erneut gelesen. Ein Image, das inzwischen eingebunden, wiederhergestellt oder registriert wurde, wird übersprungen, und der Lauf sagt, warum. Lässt sich eine Config mittendrin nicht mehr lesen, stoppt der Lauf, meldet, was er gelöscht und was er belassen hat, auch in JSON, und endet mit 1.

In der Web-Konsole und über `rdc serve` liest ein Lauf nur eine Config. Er listet die Images auf, die diese Config selbst archiviert hat, und löscht keines. Führen Sie den Befehl mit `rdc` auf einem Computer aus, um sie zu löschen.

### Unbekannte Images mit `--prune-unknown` löschen

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repositories, die angelegt wurden, bevor es den State-Mirror gab, und seither nicht erneut eingebunden wurden, erscheinen in `rdc repo list -m` als `unknown`, was auch immer sie sind. Prüfen Sie den Dry-Run, bevor Sie löschen.

Wird ein Fork mit `rdc repo up` gestartet, wird festgehalten, dass er ein Fork ist, und `--prune-unknown` löscht einen so festgehaltenen Fork nie. Nur ein Repository, das eine Config nennt, lässt sich auf diese Weise starten. Ein ursprüngliches Repository wird nur durch eine Config geschützt, die dieser Computer lesen kann. Gehört ein Image auf der Liste zu einer Config auf einem anderen Computer, führen Sie den Befehl hier nicht ohne `--dry-run` aus: Der Lauf kann dieses Image löschen.

Der Lauf listet GUID, Größe und Alter jedes Images sowie die gelesenen Configs auf. Configs auf anderen Computern gehören nicht dazu, sodass ein Image, das eine davon nutzt, auf der Liste stehen kann.

### Entfernen, was Pushes aufbewahrt haben

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Ein Push auf eine andere Maschine behält auf beiden Maschinen eine Kopie des Images, damit der nächste Push nur den Unterschied überträgt. `--push-bases` listet diese Kopien auf und entfernt nichts anderes. Entfernt wird nur eine Kopie, die sicher eine solche ist: Die Maschine oder eine Config hat einen Eintrag über den Push. Eine Kopie, die jemand als App geöffnet hat, bleibt, ebenso alles, bei dem sich der Lauf nicht sicher ist. Er listet zuerst den Speicherplatz auf und fragt nach. Der nächste Push dieser Apps überträgt das ganze Image einmal. Eine KI und ein Lauf in der Web-Konsole erhalten nur die Liste. Ein gelöschtes Repository nimmt seine Kopien auf beiden Maschinen mit und nennt die, die eine Maschine behalten hat. Diese entfernt `--push-bases` später.

## Config-Bereinigung

`rdc config prune` arbeitet nur an der lokalen Config-Datei, ohne SSH. Es bereinigt drei Bereiche:

1. **Einträge im Zertifikats-Cache**, deren Repository, Maschine oder GUID nicht mehr in der Config steht.
2. **Abgelaufene archivierte Repositories**, die vor mehr als 90 Tagen gelöscht wurden, wenn ein anderer Eintrag der Config denselben Datenträgerschlüssel hat. Ein Eintrag, der die einzige Kopie eines Datenträgerschlüssels enthält, bleibt, egal wie alt er ist, und der Befehl nennt ihn. Jüngere Einträge werden mit den verbleibenden Tagen gemeldet.
3. **Hängende Referenzen**: eine Maschine, die an eine nicht mehr existierende Strategie gebunden ist, und Strategiefilter, die ein nicht mehr existierendes Repository nennen. Ein Repository in der `--include`-Liste einer Backup-Strategie wird nur dann herausgenommen, wenn es gelöscht wurde, oder nach einer Rückfrage, weil eine umbenannte App sonst ihr Backup verlieren würde. Steht ihr neuer Name sicher fest, übernimmt die Liste ihn. Der letzte Name einer Liste bleibt immer stehen, da eine leere Liste alle Originale bedeutet.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flag | Wirkung |
|------|--------|
| `--purge-archived` | Jedes archivierte Repository samt Datenträgerschlüssel löschen, unabhängig vom Alter. Backups dieser Repositorys lassen sich danach nicht mehr öffnen. Der Befehl listet jedes auf, markiert die einzigen Kopien eines Schlüssels und fordert eine Person auf, die Anzahl der Einträge einzutippen. Agenten werden abgewiesen |
| `--orphan-repos` | Repository-Einträge, die auf keiner Maschine liegen, ins Archiv verschieben. Jeder behält seinen Datenträgerschlüssel und seine Repository-Secrets. Eine KI tut dies nur mit der Zustimmung eines Menschen. Führen Sie zuerst `rdc config reconcile` aus |
| `--gone-machine-repos` | Einträge archivieren, die auf einer Maschine liegen, die nicht mehr in der Config steht. Wählt nur diesen Bereich |

Aktive Ressourcen, Credentials, der Account-Block und Known Hosts werden nie berührt.

## Sicherheit

- **Mehrere Configs.** Beide Flags lesen jede Config-Datei auf dem Computer, sodass ein Repository in `production.json` eine Bereinigung gegen `staging.json` übersteht. Eine veraltete Config verliert diesen Schutz.
- **Archivierte Einträge.** Ein Repository, das mit `--archive-config` entfernt wurde, lässt sich mit `rdc repo admin archive restore <guid>` wiederherstellen. Nach 90 Tagen löschen beide Bereinigungsbefehle den Eintrag, es sei denn, er enthält die einzige Kopie seines Datenträgerschlüssels. Ein solcher Eintrag verschwindet nur, wenn ihn eine Person mit `rdc repo admin archive purge <guid>` endgültig löscht.
- **Kulanzfrist für Images.** Beide Flags lassen das Image eines archivierten Repositorys 7 Tage auf der Maschine, auf der es gelöscht wurde, außer `--force` wird angegeben. `--grace-days` hat Vorrang vor `defaults.pruneGraceDays`, das Vorrang vor 7 hat. Den Standard setzen Sie mit `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Die 90 Tage verkürzt das nicht. Gehen die Uhren von Computer und Maschine unterschiedlich, zählt die Uhr, die nachgeht.
- **Ganze Maschinen und Datastores.** `rdc machine deprovision` und `rdc datastore delete` werden abgelehnt, solange ein Image darin nicht von der aktuellen Config genannt wird, solange dort noch eine gelöschte App aufbewahrt wird oder wenn sich die Images nicht auflisten lassen. `--force` ändert daran nichts. Eine Maschine, die nicht mehr existiert oder nicht mehr antwortet, entfernen Sie mit `rdc machine remove` aus der Config, was nichts zerstört.

## Verwandte Themen

- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention)
- [Repositories](/de/docs/repositories)
- [Backup-Download](/de/docs/backup-download)
