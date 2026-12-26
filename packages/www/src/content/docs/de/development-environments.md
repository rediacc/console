---
title: Entwicklungsumgebungen, die in Sekunden bereitstehen
description: Ein Produktions-Repository in Sekunden in eine isolierte, wegwerfbare Entwicklungsumgebung mit denselben Daten und Diensten forken.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: de
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Entwicklungsumgebungen, die in Sekunden bereitstehen

Staging-Umgebungen driften durch manuelle Änderungen, abweichende Versionen und veraltete Daten von der Produktion weg. Ein [Fork](/de/docs/repositories) vermeidet das: Er ist eine Kopie eines Repositorys, die unveränderte Daten mit ihrer Quelle teilt, die Umgebung startet also in Sekunden mit den echten Daten und den echten Dienstdefinitionen und belegt fast keinen zusätzlichen Speicherplatz, bis sie auseinanderläuft.

> Diese Seite beschreibt einen Anwendungsfall, keine Kundenfallstudie.

## Was ein Fork einem Entwickler bietet

- **Gleichstand mit der Produktion.** Der Fork hat die Dateien, Datenbanken und Compose-Definitionen des Originals im Moment des Forkens.
- **Tempo.** Das Forken dauert bei einem Repository mit 1 GB und einem mit 100 GB etwa gleich lang. `--up` bindet ein und startet die Dienste im selben Schritt.
- **Isolation.** Der Fork hat einen eigenen Docker-Daemon und eigene private Adressen. Arbeit darin kann das Original nicht berühren.
- **Geringe Kosten.** Gemeinsame Blöcke werden einmal gespeichert, sodass nur Änderungen Platz belegen.
- **Sichere Zugangsdaten.** [Repository-Secrets](/de/docs/repositories-secrets) werden nicht in Forks kopiert, sodass eine Entwicklungskopie gegenüber externen Diensten nicht als Produktionsidentität auftreten kann.

Zugangsdaten, die in Dateien im Repository geschrieben wurden, werden mit den Daten kopiert. Siehe [Was Rediacc nicht isoliert](/de/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Eine Umgebung anlegen und verwerfen

1. Forken Sie das Repository und starten Sie es:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Lesen Sie die Proxy-Routen in der Ausgabe oder führen Sie `rdc machine status server-1 --containers` aus. Fork-Routen liegen unter der Subdomain des Originals, zum Beispiel `api-fork-feature-x.my-app.server-1.example.com`.
3. Arbeiten Sie im Fork. `rdc repo diff my-app:feature-x` zeigt, welche Dateien sich geändert haben.
4. Entfernen Sie ihn, wenn Sie fertig sind:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Dieselben Befehle laufen aus einem Skript oder einem CI-Job, da `rdc` ein Kommandozeilenwerkzeug ist. Fügen Sie `--no-wait` zu `--up` hinzu, wenn der nächste Schritt die bereiten Dienste nicht braucht.

## Einen erhaltenswerten Zustand bewahren

Ein Fork, der sich als nützlich erweist, lässt sich in einen benannten Commit einfrieren und später wieder auschecken. Siehe [Git-ähnliches Branching](/de/docs/repo-branching).

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Git-ähnliches Branching](/de/docs/repo-branching)
- [rdc repo diff](/de/docs/repo-diff)
- [Wiederherstellung per Zeitreise](/de/docs/time-travel-recovery)
- [Risikofreie Upgrades](/de/docs/risk-free-upgrades)
