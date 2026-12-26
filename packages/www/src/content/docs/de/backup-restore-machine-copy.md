---
title: "Maschine-zu-Maschine-Kopien"
description: "Ein Repository auf eine andere Maschine pushen, zurückholen, auflisten, was ein Push hinterlassen hat, und ein Repository zwischen Maschinen migrieren."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: de
sourceHash: "0d31f759ed6a16b6"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Maschine-zu-Maschine-Kopien

`rdc repo push` und `rdc repo pull` kopieren ein verschlüsseltes Repository über SSH zwischen zwei Maschinen, die bereits in der Config stehen. An der Kopie selbst sind weder ein Account-Server noch Cloud-Speicher beteiligt. Beide Befehle erfordern eine gültige Repository-Lizenz, und eine Kostenlose Lizenz genügt ([Was jede Operation braucht](/de/docs/subscription-licensing-operations)). Für einen Verlauf zu bestimmten Zeitpunkten nutzen Sie stattdessen [Snapshots](/de/docs/backup-restore-snapshots).

Jeder Befehl wirkt auf ein Repository, das per Ref adressiert wird (`name`, `name:tag` oder `name@machine`). Eine Form für alle Repositories gibt es nicht.

## Push

```bash
rdc repo push my-app --to server-1
```

Das Image wird mit derselben GUID kopiert, es ist also ein Backup oder eine Migration, kein Fork. Für eine unabhängige Kopie führen Sie zuerst `rdc repo fork` aus und pushen den Fork. Der erste Push überträgt das ganze Image. Spätere Pushes senden nur geänderte Blöcke gegen ein aufbewahrtes Basis-Image, ohne Flags. Die Kopie landet als Backup-Artefakt, nicht als laufendes Repository. So machen Sie daraus eines:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Option | Wirkung |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Ziel. Ein Speichername wird abgelehnt |
| `--provision <provider>` | Das Ziel über einen Cloud-Anbieter anlegen, falls es fehlt |
| `--checkpoint` | Wird in dieser Version nicht akzeptiert. Die App startet von ihrem Datenträger aus |
| `--force` | Ein vorhandenes Backup überschreiben |
| `--bwlimit <limit>` | Übertragungslimit, etwa `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Basis-Image oder Block-Delta-Strategie ausdrücklich wählen |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Hängen Sie das Repository aus, falls es eingebunden ist. Pull weigert sich, ein Repository zu ersetzen, das in Benutzung ist, auch ein verzeichnisbasiertes.
2. Führen Sie den Pull aus. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` und `--strategy` entsprechen dem Push.
3. Mit `--up` binden Sie ein und stellen im selben Befehl bereit, oder führen danach `rdc repo up` aus.

## Wenn die Kopie am Ziel neuer sein könnte

Ein Push oder Pull ersetzt die Kopie an seinem Ziel nur, wenn diese Kopie ein früherer Stand dessen ist, was gesendet wird. Jede gewöhnliche Aktualisierung ist ein solcher Fall, und es wird nichts gefragt.

| Die Kopie am Ziel | Was passiert |
|-----------------------------|--------------|
| Ist das, was eine frühere Übertragung von hier dort hinterlassen hat | Wird ersetzt |
| Wurde seitdem dort benutzt, oder etwas anderes wurde an ihre Stelle gesetzt | Die Übertragung wird abgelehnt, bevor etwas gesendet wird, auch mit `--force` |
| Nichts belegt, welche älter ist | Wird beiseitegelegt, und die Übertragung läuft weiter |

Das Ergebnis der Übertragung nennt eine beiseitegelegte Kopie mit ihrer Größe und dem letzten Schreibzugriff. Sie bleibt, bis ein Mensch sie löscht. `rdc machine health` meldet sie, und es meldet auch abgelehnte Übertragungen, mit Exit-Code 1, bis jemand entscheidet. Auf der Maschine, die die Kopie hält, zeigt dies jede davon mit den Befehlen, die sie zurückholen oder löschen:

```bash
sudo renet repository put-aside --list
```

Die erste Übertragung nach einem Update kann eine Kopie einmal beiseitelegen, weil keine frühere einen Eintrag hinterlassen hat. Für jedes Repository wird eine Kopie aufbewahrt. Steht eine zweite in Zweifel, wird die Übertragung abgelehnt.

Das Starten eines Standbys zählt als Benutzung, und der nächste Push dorthin wird abgelehnt. Um ein Standby auszuprobieren, forken Sie die Kopie dort und starten Sie den Fork.

Ein Schreibzugriff zählt nach seinem Zeitpunkt. rdc erkennt keinen, der einer Datei in einem verzeichnisbasierten Repository genau ihren alten Zeitstempel zurückgibt, wie es `rsync --inplace -t` oder ein VeraCrypt-Container können.

Ein Pull prüft den freien Platz nicht vorab. Er braucht auf der Maschine, die abholt, bis zur Größe des Repositorys. Läuft die Platte voll, schlägt der Pull fehl, das Abgeholte wird entfernt, und die Kopie dort bleibt, wie sie war.

Das rdc, das die Übertragung startet, entscheidet darüber. Daher braucht jeder Computer und jeder Job, der pusht, ein aktuelles rdc.

## Sehen, was ein Push hinterlassen hat

```bash
rdc repo list --machine server-1
```

Die Kopie erscheint unter ihrem eigenen Namen. Eine zweite Zeile mit einer rohen GUID ist die aufbewahrte Basis, die den nächsten Push inkrementell macht. `rdc backup list --machine <machine>` liest nur die Ordner `hot/` und `cold/` geplanter Läufe und zeigt daher keine gepushte Kopie.

## Migrieren

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Die Migration überträgt in zwei Phasen, einer Massenkopie, während das Repository läuft, und einem kurzen Stopp für das Delta. Sie verschiebt das Repository, daher werden die Quell-Images danach gelöscht. Mit `--keep-source` behalten Sie sie. Ein Push lässt die Quelle unberührt.

| Option | Wirkung |
|--------|--------|
| `--provision <provider>` | Das Ziel über einen Anbieter wie `hetzner` oder `linode` anlegen |
| `--checkpoint` | Wird in dieser Version nicht akzeptiert. Die App startet von ihrem Datenträger aus |
| `--skip-dns` | Die Aktualisierung der DNS-Einträge überspringen |
| `--bwlimit`, `--delta-base`, `--strategy` | Wie beim Push |

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Backup-Download](/de/docs/backup-download)
- [Repositories](/de/docs/repositories)
