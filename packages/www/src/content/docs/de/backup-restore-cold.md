---
title: "Cold-Snapshots"
description: "Ein Repository rund um das Einfrieren stoppen, damit das gespeicherte Image anwendungskonsistent ist, und was ein Cold-Lauf ablehnt."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: de
sourceHash: "2836918c2216fdac"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Cold-Snapshots

Ein Hot-Snapshot ist absturzkonsistent: der Zustand nach einem Stromausfall, ohne Ausfallzeit. Die meisten Datenbanken und Queues erholen sich davon. Ein Cold-Snapshot stoppt die Container des Repositorys vor dem Einfrieren, sodass die Anwendung das Image öffnet, ohne zuerst eine Wiederherstellung durchzuführen. Cold tauscht einen kurzen Ausfall gegen diese Garantie.

```bash
rdc backup snapshot my-app --cold
```

## Was ein Cold-Lauf tut

Für jedes ausgewählte Repository:

1. Seine Container über den Rediaccfile-Hook `down()` stoppen.
2. Das Repository auf die Platte schreiben.
3. Bestätigen, dass die Container gestoppt sind.
4. Eine sofortige Kopie des Repositorys zu diesem Zeitpunkt anlegen.
5. Die Container wieder starten.

Der Upload beginnt erst, wenn jedes Repository wieder läuft. Der Ausfall besteht aus Stoppen und Starten und wächst nicht mit der Größe des Repositorys, denn die Kopie dauert unabhängig von der Größe gleich lang, nur einen Augenblick. Ein Repository ohne laufende Container wird ohne Ausfall gesnapshottet.

Typisches Stoppen und Starten pro Repository: 5-15 s bei einem kleinen, 20-45 s bei einer Web-App mit Cache, 60-120 s bei einer Datenbank mit Queues und Mail. Repositories starten gleichzeitig neu, die Laufzeit des Laufs hängt daher vom Host ab.

## Was ein Cold-Lauf ablehnt

Ein Cold-Lauf wird nie stillschweigend zu Hot herabgestuft.

- **Container, die nicht gestoppt wurden.** Das Repository wird abgelehnt. Eine nicht bestätigte Beendigung gilt als nicht gestoppt.
- **Eine nicht lesbare Lizenz.** Ein solches Repository wird übersprungen, ohne gestoppt zu werden. Ist keine lesbar, wird der Lauf abgelehnt, bevor etwas stoppt.
- **Ein zweiter Cold-Lauf auf demselben Datastore.** Eine belegte Sperre lehnt ihn sofort ab.

Wird ein Lauf unterbrochen, während Container unten sind, werden sie vor dem Beenden wieder gestartet, und die Wiederherstellung der Maschine startet sie neu, falls der Lauf nicht mehr existiert.

## Das Ergebnis prüfen

Schlägt `up()` nach dem Snapshot fehl, werden die Container direkt neu gestartet, und ein Watchdog versucht es weiter, bis sie laufen, unabhängig von ihrer Neustart-Richtlinie.

1. Führen Sie `rdc machine status <machine> --containers` aus und vergleichen Sie mit der erwarteten Menge.
2. Lesen Sie die letzte Logzeile des Laufs, `Cold backup: post-snapshot restart summary`. Ein nicht leeres `failed_repos` nennt Repositories, die Sie prüfen sollten.

## Überlappende Zeitpläne

Ein Lauf, der länger dauert als das Intervall seines Zeitplans, reiht keinen weiteren ein. Timer-Auslösungen während des Laufs entfallen, ohne Alarm und ohne Nachholen, und `Persistent=true` spielt sie nicht erneut ab. Prüfen Sie `systemctl show <unit> -p ActiveEnterTimestamp` bei einem Dienst, der länger als erwartet aktiviert wird. Damit jeder Zyklus läuft, nutzen Sie `OnUnitInactiveSec` statt `OnCalendar`: Das startet jeden Lauf, nachdem der vorige endet, und lässt die Tageszeit driften.

## Hot oder Cold wählen

| | Hot | Cold |
|---|-----|------|
| Konsistenz | Absturzkonsistent | Anwendungskonsistent |
| Ausfallzeit | Keine | Stoppen und Starten pro Repository |
| Häufigkeit | Stündlich oder schneller | Täglich oder wöchentlich |

Beide schreiben in denselben Chunk-Store, und Daten, die beide enthalten, werden nur einmal gespeichert. Ein Repository kann eine stündliche Hot-Strategie und eine wöchentliche Cold-Strategie haben. Strategien stehen unter [Geplante Backups](/de/docs/backup-restore-schedules).

## Verwandte Themen

- [Backup-Snapshots](/de/docs/backup-restore-snapshots)
- [Autostart & Wiederherstellung](/de/docs/autostart-recovery)
