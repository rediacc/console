---
title: "Sehen, was ein KI-Agent oder ein Teammitglied an einer laufenden App geändert hat, bevor Sie es übernehmen"
description: "rdc repo diff listet jede Datei auf, die ein Fork verändert hat, in der Schreibweise von git status. So wird eine Änderung an einer laufenden App geprüft, bevor sie in die Produktion gelangt."
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: de
audience: "Teams, die KI-Agenten oder Kollegen an Kopien der Produktion arbeiten lassen und das Ergebnis prüfen müssen, bevor es live geht"
readerProblem: "Nachdem ein Agent oder ein Kollege an einer Kopie einer laufenden App gearbeitet hat, kann niemand genau sagen, welche Dateien, Einstellungen oder Daten sich geändert haben."
benefit: "Eine Dateiliste im Stil von git mit allem, was ein Fork verändert hat, zu Kosten, die sich nach der Größe der Änderung richten und nicht nach der Größe der App."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **Kurzfassung.** Teams, die einen KI-Agenten oder einen Kollegen an einer Kopie der Produktion arbeiten lassen, stehen am Ende vor derselben Frage: Was genau hat sich geändert? `rdc repo diff` beantwortet sie mit der Dateiliste, die git-Nutzer ohnehin lesen können (A, M, D, R), und die Kosten richten sich nach der Änderung. Eine App mit 1 GB und eine mit 100 GB brauchen bei denselben Änderungen gleich lang.

## Das Problem

Ein Fork einer laufenden App ist der sichere Ort für eine riskante Änderung: Ein KI-Agent probiert eine Korrektur aus, ein Teammitglied testet ein Upgrade, eine Wiederherstellung wird zur Prüfung eingespielt. Schwierig wird es danach. Bevor irgendetwas in die Produktion zurückgeht, muss jemand wissen, was die Arbeit berührt hat.

Ohne Diff sind die Möglichkeiten schlecht. Beide Kopien einhängen und jede Datei von Hand vergleichen, was mit wachsender App immer länger dauert. Der Zusammenfassung des Agenten vertrauen, die eine Behauptung ist und kein Beleg. Oder die Prüfung überspringen und übernehmen, und genau so landet mit einem „kleinen Fix“ eine geänderte Konfiguration, die niemand gesehen hat.

## Was sich ändert

- **Ein Prüfschritt für laufende Infrastruktur.** Der Fork ist der Branch, der Diff ist das Review. Die Änderungen sind sichtbar, bevor sie übernommen werden.
- **Vertraute Ausgabe.** Hinzugefügte, geänderte, gelöschte und umbenannte Dateien in der Schreibweise von `git status --short`, auf Wunsch mit Größen pro Datei und Text-Diffs.
- **Die Kosten folgen der Änderung.** Der Befehl vergleicht nur, was die beiden Kopien nicht gemeinsam haben, daher bleibt eine kleine Änderung an einer großen App schnell.
- **Überall gefahrlos ausführbar.** Der Diff ist schreibgeschützt und läuft auf der Maschine, die beide Kopien hält.

Die [Referenz zu repo diff](/de/docs/repo-diff) beschreibt alle Optionen.

## So sieht es aus

Ein Agent hat die App `orders` geforkt, im Fork eine Korrektur eingespielt und angehalten. Das Review beginnt mit einem Befehl:

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

Für den Agenten selbst gibt es dasselbe Ergebnis als JSON, damit er seine Änderungen melden kann, bevor er um Freigabe bittet:

```bash
rdc repo diff orders:fix-checkout -o json
```

Weitere Ansichten dienen demselben Review:

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Review durch den Agenten

Einen Agenten, der seinen Diff zeigt, bevor er etwas übernimmt, kann ein Team in die Nähe der Produktion lassen. Der mögliche Schaden lässt sich prüfen, statt nur behauptet zu werden. Eine Prüferin liest die Liste, öffnet die relevanten Text-Diffs und gibt den Fork frei oder löscht ihn.

### Wiederherstellung proben

Derselbe Befehl prüft eine Wiederherstellung, ohne die Produktion anzufassen. Spielen Sie ein Backup in eine separate Kopie ein und vergleichen Sie sie per Diff mit der Live-App. Die Liste zeigt, ob die Wiederherstellung die erwarteten Dateien zurückgebracht hat und was sich seit dem Backup verändert hat. Für eine regelmäßige Prüfung, ob sich ein Backup überhaupt wiederherstellen lässt, erledigt `rdc backup verify orders --restore-test` den kompletten Durchlauf und löscht die Kopie danach ([Backups prüfen](/de/docs/backup-restore-verify)).

## Belege

- **Die Größe bestimmt nicht die Dauer.** Die Kosten richten sich nach der Zahl der geänderten Blöcke, daher brauchen ein Repository mit 1 GB und eines mit 100 GB bei denselben Änderungen gleich lang ([Referenz zu repo diff](/de/docs/repo-diff)).
- **Eine Datei in einem Repository mit 1 GB.** Die Ausgabe oben stammt aus einem echten Lauf auf einem Test-Repository mit 1 GB (hier in `orders` umbenannt), in dem eine Datei bearbeitet wurde. Der Diff meldete genau diese Datei.
- **Standardmäßig genau.** Jede als geändert markierte Datei wird durch einen Inhaltsvergleich auf beiden Seiten bestätigt. `--fast` überspringt diese Bestätigung, wenn Tempo wichtiger ist als ein seltener Fehlalarm.

## Grenzen

- **Nur verwandte Kopien.** Beide Seiten müssen einen gemeinsamen Vorfahren haben, etwa ein Fork und sein Original. Zwei nicht verwandte Repositories lassen sich nicht vergleichen, so wie auch `git diff` zwischen unabhängigen Historien wenig aussagt.
- **Nur Text-Diffs.** `--content` zeigt einen Unified Diff für Textdateien. Bei Binärdateien lautet die Meldung `Binary files differ`.
- **Umbenennungen folgen der Dateiidentität.** Eine Datei, die gelöscht und unter neuem Namen neu angelegt wird, erscheint als eine Löschung und eine Hinzufügung, nicht als Umbenennung.
- **Viele Schreibvorgänge bremsen.** Ein Dateisystem mit vielen zufälligen Schreibzugriffen braucht länger für den Scan, Sekunden statt Millisekunden, selbst wenn sich nur wenige Bytes geändert haben. Unabhängig von der Größe der App bleibt es trotzdem.

## Nächster Schritt

Forken Sie eine App, ändern Sie eine Datei und führen Sie den Diff aus, wie in der [Referenz zu repo diff](/de/docs/repo-diff) beschrieben.
