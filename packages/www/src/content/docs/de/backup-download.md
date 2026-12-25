---
title: "Backup-Download"
description: "Das verschlüsselte Image eines Repositorys in ein lokales Verzeichnis oder auf ein externes Laufwerk kopieren, eine Datei je Snapshot behalten oder ohne Maschine aus dem Backup-Store neu aufbauen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: de
sourceHash: "081d4435f059ca03"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Backup-Download

`rdc backup download` hält eine Kopie des verschlüsselten Images eines Repositorys in einem lokalen Verzeichnis oder auf einem externen Laufwerk. Die Kopie ist derselbe Chiffretext, der auf der Maschine liegt, und der Datenträgerschlüssel, der ihn öffnet, bleibt in der Config. Die Registrierung bei [Config Storage](/de/docs/config-storage) ist daher der Weg, ihn sicher aufzubewahren. Ohne den Datenträgerschlüssel lässt sich das Image nicht öffnen.

## Von einer Maschine herunterladen

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Binden Sie das Laufwerk ein. `--to` muss ein vorhandenes, beschreibbares Verzeichnis sein und wird nie angelegt.
2. Führen Sie den Befehl aus. Jeder Lauf erstellt vorübergehend einen Snapshot des Repositorys, sendet die Unterschiede mit rsync und vergleicht einen sha256 mit dem Snapshot der Maschine.
3. Das Image liegt unter `<machine>/<name>.<tag>.<time>.img`, daneben eine Datei `.state.json`.

Jeder Lauf schreibt eine eigene Datei, frühere Kopien bleiben also erhalten. Um Übertragung und Platz zu sparen, ergänzen Sie `--update`: Der Lauf wandelt dann die neueste frühere Kopie per rsync-Delta in den neuen Snapshot um, und das Ziel braucht Platz für eine Kopie, nicht für zwei. Die ältere Kopie gibt es danach nicht mehr, und die Ausgabe nennt beide Snapshots. `--update <file>` wählt eine andere Kopie. Der freie Speicherplatz wird vorab geprüft.

Nützliche Flags: `--all -m <machine>` kopiert jedes Grand-Repository der Maschine (`--include-forks` nimmt Forks hinzu), `--bwlimit <rate>` begrenzt die Bandbreite (`100Mbps`, `12.5M`), `--checkpoint` friert das Repository zuerst ein, `--retries <n>` legt die Wiederholungen nach einem Netzwerkfehler fest (Standard 3), `--skip-verify` überspringt den sha256-Vergleich und `--skip-space-check` warnt, statt abzulehnen, wenn der freie Platz knapp sein könnte.

### Unterbrochene Läufe

Die Zustandsdatei hält `status` fest, der `incomplete` (nicht nutzbar) bleibt, bis ein Lauf verifiziert ist. Führen Sie nach einer Unterbrechung denselben Befehl erneut aus. Es werden nur die Unterschiede gesendet, und er endet mit 0, sobald der Status `complete` ist.

### Voraussetzungen und Laufwerke

Die Übertragung braucht lokal rsync 3.1.3 oder neuer, ohne SFTP-Ausweichweg. Unter macOS führen Sie `brew install rsync` aus, weil das mitgelieferte openrsync es nicht ausführen kann. Unter Windows installieren Sie MSYS2 mit rsync oder nutzen die Desktop-App. FAT32 kann keine Datei über 4 GiB aufnehmen, und der Lauf wird abgelehnt. exFAT ohne Unterstützung für Sparse-Dateien speichert die volle scheinbare Größe.

## Aus dem Backup-Store herunterladen

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` baut das Image aus dem Chunk-Store auf, ohne dass eine Maschine beteiligt ist. Es nimmt genau einen Repository-Namen und keines der oben genannten Flags für den Maschinen-Download, weil der Abruf aus dem Store jeden Chunk verifiziert und selbst fortsetzt.

- **Token.** `REDIACC_TOKEN` braucht die Scopes `backup:read` und `backup:restore`. Eine CLI-Anmeldung trägt nie `backup:restore`, erstellen Sie das Token daher auf der Seite API Tokens des Portals, für ein Team, als Owner oder Admin der Organisation.
- **Snapshot.** Der neueste des genannten Repositorys wird abgerufen. Ein Fork hat eigene Snapshots, geben Sie ihn also als `name:tag` an. `--at <time|snapshot>` wählt einen anderen, und `--from <storeId>` liest einen benannten [Store](/de/docs/backup-destinations).
- **Skript.** Kommen Backups des Repositorys von zwei Maschinen und kann `rdc` nicht erkennen, welche gemeint ist, wird ein Skript abgelehnt. Nennen Sie die Maschine einmal, als `mail@<machine>`, und derselbe Befehl funktioniert jede Nacht. Für eine Maschine, die nicht in der Config steht, gibt die Ablehnung einen Code aus, der anstelle ihres Namens verwendet wird.
- **Fortsetzen.** Ein unterbrochener Abruf behält die Teilkopie, und derselbe Befehl macht weiter.

Das Image wird nach `<dir>/<name>.<tag>.<snapshot>.img` geschrieben. `<snapshot>` ist die UTC-Zeit und die Kurz-ID des Snapshots, jeder Snapshot behält also seine eigene Datei, und ein Download verändert nie einen anderen. Außerhalb von Linux bleibt es verschlüsselt und lässt sich lokal nicht öffnen, senden Sie es daher mit `rdc backup upload` an eine Linux-Maschine.

Um Übertragung und Platz zu sparen, wandelt `--update <file>` ein älteres Image im selben Verzeichnis in den geholten Snapshot um. Das ältere Image gibt es danach nicht mehr, und die Ausgabe nennt beide Snapshots.

## Eine Kopie zurückladen

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` sendet ein heruntergeladenes Image an eine Maschine und registriert es als neues Repository. Die Übertragung setzt nach einer Unterbrechung fort, und die Maschine prüft den sha256 und bestätigt, dass das Image ein gültiges verschlüsseltes Repository ist, bevor sie es ablegt. Die Zustandsdatei neben dem Image liefert den Datenträgerschlüssel, oder `--from-repo <name>` nennt das Repository, das ihn liefert, falls die Datei verloren ist. Weitere Flags: `--as <name>` benennt das Repository, `--datastore <name>` wählt den Datastore, `--up` startet es, `--bwlimit` und `--retries` entsprechen dem Download, und `--skip-verify` überspringt den sha256-Vergleich.

Ein hochgeladenes Image bringt eigene Daten des Kunden zurück. Seine erste Lizenz wartet nie wegen der Zahl der Maschinen, auch wenn das Repository erst Tage später oder von einem anderen Computer mit derselben Konfiguration startet. Kennt das Konto das Repository nicht, aus dem das Image kopiert wurde, zählt die Lizenz als neue Arbeit, und `rdc` sagt das vor der Übertragung. Ein älteres `rdc`, das die Konfiguration vor dieser ersten Lizenz ändert, verwirft den Ursprung, und die Lizenz zählt dann als neue Arbeit: zuerst jedes `rdc` aktualisieren, das diese Konfiguration nutzt.

## Veraltete Übertragungs-Snapshots

Eine hart abgebrochene Übertragung kann ihren Snapshot zurücklassen. `rdc machine prune <machine>` entfernt ihn (`--dry-run` listet zuerst auf).

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Maschine-zu-Maschine-Kopien](/de/docs/backup-restore-machine-copy)
- [Bereinigung](/de/docs/pruning)
