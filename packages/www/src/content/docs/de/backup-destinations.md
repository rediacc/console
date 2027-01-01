---
title: "Backup-Ziele"
description: "Jede Backup-Strategie an mehr als einen Store senden, aus dem Store mit dem besten Snapshot wiederherstellen und pro Ziel eine Statuszeile lesen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: de
sourceHash: "b01b885de3164b32"
sourceCommit: "ca087e2d584b89f26a36ed19fba9705c57671b42"
---

# Backup-Ziele

Eine Backup-Strategie kann in mehr als einen Store schreiben. Jedes Ziel ist ein eigener Wiederherstellungspunkt mit eigenem Snapshot und eigener Statuszeile, sodass ein ausfallender Store nie einen anderen beeinträchtigt. Alle Stores gehören zu einem Konto.

## Stores

Jedes Abonnement hat einen Store namens `home`, in den ein Ziel schreibt, das keinen Store nennt. Zwei weitere Arten lassen sich registrieren.

- `hosted-r2`: eine zweite gehostete Region. Die Registrierung braucht eine ID und die Region.
- `customer-s3`: ein Bucket bei S3, RustFS oder einem anderen S3-kompatiblen Dienst. Die Registrierung braucht eine ID, den HTTPS-Endpunkt, den Bucket, die Signaturregion (Standard `us-east-1`) und ein Zugriffsschlüsselpaar.

Eine Maschine hält nie die Schlüssel eines Kunden-Buckets, nur kurzlebige URLs für einen Store.

Die Registrierung ist ein Aufruf der Account-API und kein `rdc`-Befehl: `POST /backups/stores` registriert, `GET /backups/stores` listet auf und `DELETE /backups/stores/<id>` nimmt einen Store außer Betrieb. Änderungen brauchen ein API-Token mit dem Scope `backup:manage`, das ein aktueller Owner oder Admin der Organisation erstellt hat, und das Auflisten braucht `backup:read`. Jede Änderung wird protokolliert, und keine Liste zeigt ein Secret.

Der Server prüft einen Store, bevor er ihn annimmt. Stores, die Prüfsummen nicht durchsetzen, werden abgelehnt, ein Endpunkt muss HTTPS auf Port 443 verwenden und darf nicht in einem internen Netz liegen, und ein Store, der ein Löschen verweigert, wird mit deaktivierter Bereinigung registriert. Wer eine vorhandene ID erneut registriert, rotiert deren Zugangsdaten. Ein Store lässt sich nicht außer Betrieb nehmen, solange ein aktiviertes Ziel ihn nennt, und `home` lässt sich nie außer Betrieb nehmen.

Der Tarif begrenzt die Zahl der Stores, `home` eingeschlossen: 1 mit der kostenlosen Lizenz, 2 im Gratis-Tarif, 3 bei Professional, 5 bei Business und 10 bei Enterprise.

## Den Store eines Ziels festlegen

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` setzt `--destination` voraus und steht standardmäßig auf `home`. Zwei aktivierte Ziele einer Strategie dürfen nicht denselben Store nennen, und ein nicht registrierter Store wird mit der Liste der registrierten IDs abgelehnt.

Jeder geplante Lauf erstellt pro aktiviertem Ziel einen Snapshot, in der Reihenfolge der Deklaration. Ein fehlgeschlagenes Ziel überspringt das nächste nicht, und der Lauf endet trotzdem mit einem Wert ungleich null. `--replicate-from <storeId>` macht ein Ziel zu einem Replikat, das der Account-Server aus einem anderen Store füllt, sodass die Maschine nichts dorthin hochlädt.

## Aus einem Store wiederherstellen

`backup restore`, `backup browse --at` und `backup download --store` akzeptieren `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Ohne `--from` ordnet der Account-Server die Stores, die die Abstammungslinie halten, und stellt den zuerst, dessen neuester Snapshot die letzte Verifizierung bestanden hat. Der Befehl beginnt dort und geht weiter, wenn der Fehler beim Store liegt: ein Serverfehler, ein abgelehnter Grant oder ein nicht antwortender Endpunkt. Ein fehlender, abgelaufener oder beschädigter Snapshot sieht überall gleich aus, daher wird in dem Fall dieser Fehler angezeigt. Mit `--from` wird nur dieser Store gelesen. Lässt sich die Rangfolge nicht lesen, wird `home` verwendet.

## Status pro Ziel

`rdc backup status` gibt pro Ziel eine Zeile aus: den Store, seinen letzten Lauf und dessen Ergebnis, seinen neuesten Snapshot, das letzte Verifizierungsergebnis und ob die Bereinigung aktiviert ist. Der neueste Snapshot ist der irgendeines Repositorys auf der Maschine, deshalb nennen zwei weitere Spalten einzelne Repositories: `stopped` führt die auf, deren eigenes Backup überfällig ist, und `noBackup` die ohne eigenes Backup. Ein stehengebliebenes Backup beendet den Befehl mit Exit-Code 1. Ein fehlendes tut das nicht, weil ein Zeitplan ein Repository absichtlich auslassen darf. Ein Store, über den das Konto nicht berichten kann, zeigt `-`, und die Prüfung auf verpasste Läufe erfolgt pro Store.

## Kontingent und Bereinigung

Gehostete Stores zählen nach den physisch eindeutig gespeicherten Bytes auf das Kontingent des Tarifs, angezeigt von `rdc backup usage`. Die Bytes eines Kunden-Buckets werden nicht gezählt, aber die dafür geführten Metadaten werden wie bei einem gehosteten Store gemessen.

Ein Store mit deaktivierter Bereinigung behält jedes Objekt. Abgelaufene Snapshots werden nicht mehr zur Wiederherstellung angeboten, und der Bucket wächst, bis dieselbe ID erneut mit Schlüsseln registriert wird, die löschen dürfen.

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention)
- [Geplante Backups](/de/docs/backup-restore-schedules)
