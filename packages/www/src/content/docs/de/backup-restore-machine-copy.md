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
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Maschine-zu-Maschine-Kopien

`rdc repo push` und `rdc repo pull` kopieren ein verschlüsseltes Repository über SSH zwischen zwei Maschinen, die bereits in der Config stehen. An der Kopie selbst sind weder ein Account-Server noch Cloud-Speicher beteiligt. Beide Befehle erfordern eine gültige Repository-Lizenz, und eine Kostenlose Lizenz genügt ([Was jede Operation braucht](/de/docs/subscription-licensing-operations)). Für einen Verlauf zu bestimmten Zeitpunkten nutzen Sie stattdessen [Snapshots](/de/docs/backup-restore-snapshots).

Jeder Befehl wirkt auf ein Repository, das per Ref adressiert wird (`name`, `name:tag` oder `name@machine`). Eine Form für alle Repositories gibt es nicht.

## Ein Fork auf einer anderen Maschine

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Dabei entsteht ein temporärer Fork. Er wird an `server-1` gesendet und von der ersten Maschine entfernt. Danach wird die Kopie auf der anderen Maschine gestartet. Die Config führt sie als `my-app-server-1:staging`. Ohne `--up` wird die Kopie nicht gestartet.

- Das Original läuft weiter und bleibt unverändert.
- Alle Daten der App gehen mit, auch gespeicherte Passwörter. Ressourcenlimits ebenso.
- Nach einer Unterbrechung führen Sie denselben Befehl erneut aus. Er macht da weiter, wo er aufgehört hat.

Hat `server-1` keine Domain, dann hat die Kopie keine öffentliche Adresse. So geben Sie ihr eine:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Das Image wird mit derselben GUID kopiert, es ist also ein Backup oder eine Migration, kein Fork. Für eine unabhängige Kopie [erstellen Sie einen Fork auf der anderen Maschine](#a-fork-on-another-machine). Der erste Push überträgt das ganze Image. Spätere Pushes senden nur geänderte Blöcke gegen ein aufbewahrtes Basis-Image, ohne Flags. Die Kopie landet als Backup-Artefakt, nicht als laufendes Repository. So machen Sie daraus eines:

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

Die Migration überträgt in zwei Phasen, einer Massenkopie, während das Repository läuft, und einem kurzen Stopp für das Delta. Sie verschiebt das Repository: Auf der alten Maschine läuft danach nichts mehr. Sein Datenträger bleibt dort mindestens 7 Tage erhalten, oder mit `--keep-source`, bis ein Mensch ihn löscht. Siehe [Der alte Datenträger](/de/docs/repositories-migrate#the-old-disk). Ein Push lässt die Quelle unberührt.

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
