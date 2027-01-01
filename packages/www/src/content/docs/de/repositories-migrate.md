---
title: "Ein Repository migrieren"
description: "Ein Repository mit kurzer Ausfallzeit auf eine andere Maschine verschieben und nach fehlgeschlagenen Vorgängen Überbleibsel bereinigen."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: de
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Ein Repository migrieren

`rdc repo migrate` verschiebt ein Repository von einer Maschine auf eine andere. Die erste Kopie entsteht, während die App läuft. Dann stoppt die App, die Änderungen seither folgen, und sie startet auf der neuen Maschine. Die Ausfallzeit besteht aus dem Herunterfahren der App, dieser letzten Kopie und dem Start auf der neuen Maschine, meist Sekunden bis wenige Minuten.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Wie eine Migration abläuft

1. **Vorkopie.** Die Daten werden übertragen, während das Repository auf der Quelle weiterläuft.
2. **Umschaltung.** Das Repository stoppt auf der Quelle, ein letzter Durchgang synchronisiert die verbleibenden Änderungen, und das Repository startet auf dem Ziel.
3. **Wechsel.** Das Routing zeigt auf die neue Maschine, und DNS wird aktualisiert, außer `--skip-dns` wird angegeben.

Eine App zieht zusammen mit ihren Forks um. Zuerst werden alle kopiert, während sie laufen. Dann werden die App und jeder Fork einzeln gestoppt, verschoben und wieder gestartet, die App zuerst. Ist der Datenträger verschlüsselt und enthält die Config kein Passwort dafür, wird das Passwort abgefragt, bevor etwas kopiert wird.

Beide Maschinen brauchen eine Version von Rediacc, die diesen Umzug kennt. Hat eine von beiden eine ältere Version, wird nichts kopiert, und der Befehl nennt die Maschine, die Sie aktualisieren müssen: `rdc machine setup <machine>`.

## Der alte Datenträger

Die alte Maschine behält den Datenträger jeder App mindestens 7 Tage lang nach deren Start auf der neuen Maschine. Er bleibt länger, wenn die alte Maschine zwischendurch ausgeschaltet ist, denn nur die Stunden, in denen sie läuft, zählen. Von ihm startet nichts. `rdc repo deleted list` zeigt ihn mit dem Zeitpunkt, zu dem er frühestens entfernt wird. Mit `--keep-source` bleibt er, bis ein Mensch ihn an einem Terminal löscht: `rdc repo delete my-app@server-1 --now`.

Um die App mit allem, was seither geschrieben wurde, wieder auf die alte Maschine zu verschieben, verwenden Sie denselben Befehl in umgekehrter Richtung. Das ist sofort möglich. Solange der alte Datenträger vorhanden ist, werden nur die Unterschiede übertragen:

```bash
rdc repo migrate my-app --to server-1
```

Der alte Datenträger wird dafür nur gelesen. Der Zeitpunkt, zu dem er entfernt wird, bleibt unverändert. Die alte Maschine hat dann also zwei Datenträger der App: den, der in Benutzung ist, und den älteren. `rdc repo deleted list` nennt beide. Ein Mensch am Terminal löscht den älteren mit `rdc repo delete my-app@server-1 --old-disk`. Bis dahin lässt sich die App weder löschen noch erneut auf eine andere Maschine verschieben.

Wollen Sie den alten Datenträger so übernehmen, wie er ist, ohne das seither Geschriebene, löschen Sie zuerst die App auf der neuen Maschine, damit nie zwei Exemplare von ihr neue Daten annehmen, und holen Sie dann den alten Datenträger zurück:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Eine App, die Forks hat, wird im Löschbefehl mit ihrem Tag genannt, hier `my-app:latest@server-2`.

## Wenn ein Umzug abbricht

Der Befehl sagt, wo sich die App und jeder Fork befinden: auf der alten Maschine, auf der neuen oder dazwischen gestoppt, mit vollständigen Daten. Neben jedem steht der Befehl, mit dem es weitergeht. In den meisten Fällen ist es wieder derselbe `rdc repo migrate`, der beide Maschinen abfragt und dort fortfährt, wo der Umzug stehen geblieben ist. `rdc repo status my-app` nennt auch einen Umzug, der noch offen ist, mit beiden Wegen weiter: dem Befehl, der ihn abschließt, und dem, der ihn aufgibt.

Um einen Umzug aufzugeben, solange die App noch auf der alten Maschine ist, nennen Sie dasselbe Ziel mit `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Die App bleibt, wo sie ist, und die Kopie, die auf dem Ziel wartet, wird gelöscht. Der Befehl sagt außerdem, was von der App und ihren Forks läuft. Bricht ein Umzug ab, bleibt das, was vorher gestoppt war, gestoppt. Unmittelbar nach einem Abbruch kann es sein, dass die Maschine noch dabei ist, die App wieder zu starten: Dann bittet der Befehl, ihn in einigen Minuten zu wiederholen. Ist der Umzug schon weiter, wird das Aufgeben abgelehnt, und die Meldung nennt den Befehl, der den Umzug abschließt. `--abandon` funktioniert auch für eine App, die inzwischen auf ihrer alten Maschine gelöscht wurde. Einen solchen Umzug kann nur ein Mensch aufgeben, und nur solange die alte Maschine nachweist, dass sie noch die vollständige Platte hat.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Optionen

| Option | Beschreibung |
|---|---|
| `--to <place>` | Zielmaschine oder -cluster |
| `--provision <provider>` | Das Ziel zuvor über einen Cloud-Anbieter bereitstellen, zum Beispiel `hetzner` oder `linode` |
| `--checkpoint` | Wird in dieser Version nicht akzeptiert. Die App startet von ihrem Datenträger aus |
| `--bwlimit <limit>` | Übertragungslimit, zum Beispiel `12.5M`, `12Mi` oder `100Mbps` |
| `--skip-dns` | DNS-Einträge unverändert lassen |
| `--keep-source` | Den alten Datenträger behalten, bis ein Mensch ihn löscht. Ohne diese Option wird er frühestens nach 7 Tagen entfernt |
| `--abandon` | Einen abgebrochenen Umzug aufgeben, solange die App noch auf der alten Maschine ist |
| `--delta-base <guid>`, `--strategy <strategy>` | Erweiterte Steuerung des Deltas bei der Umschaltung. Siehe [Delta-Übertragung](/de/docs/repo-branching-delta) |

## Push oder Migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Vorgang | Kopieren | Verschieben |
| Quelle danach | Unverändert | Gestoppt, ihr Datenträger bleibt mindestens 7 Tage erhalten, oder mit `--keep-source`, bis ein Mensch ihn löscht |
| Ausfallzeit | Keine | Kurze Umschaltung |
| DNS-Update | Nein | Ja, außer mit `--skip-dns` |
| Typische Verwendung | Backup, Staging-Klon | Maschinenersatz |

## Überbleibsel bereinigen

Nach dem Löschen von Repositories oder der Erholung von fehlgeschlagenen Vorgängen können verwaiste Mount-Verzeichnisse und Lock-Dateien zurückbleiben. Zeigen Sie die Vorschau und entfernen Sie sie dann:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Entfernt werden nur Ressourcen ohne passendes Repository-Image, und nicht leere Mount-Verzeichnisse werden nie entfernt. Alle Optionen stehen unter [Bereinigung](/de/docs/pruning).

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Tutorial zur Live-Migration](/de/docs/tutorial-live-migration)
- [Migrationsleitfaden](/de/docs/migration)
