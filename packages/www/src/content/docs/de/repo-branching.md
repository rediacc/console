---
title: "Git-ähnliches Branching"
description: "Forks wie Git-Commits behandeln: einen Fork in einen unveränderlichen Commit einfrieren, Branches benennen, Commits in beschreibbare Forks auschecken und den Verlauf durchlaufen."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: de
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Git-ähnliches Branching

Rediacc macht aus sofortigen Forks einen Git-ähnlichen Verlauf. Ein **Commit** ist ein eingefrorener, byte-stabiler Fork, der sich nicht einbinden lässt. Ein **Branch** ist ein Name, der auf einen Commit zeigt. `rdc repo checkout` macht aus einem Commit wieder einen beschreibbaren Fork, und `rdc repo merge` führt zwei Verlaufslinien zusammen.

Die Maschine hält die Commits. Die lokale CLI-Config hält die Branch-Namen, `HEAD` und das Reflog, dieselbe Aufteilung, die Git zwischen Objekten und Refs macht.

## Wann man es nutzt

- Einen erhaltenswerten Fork einfrieren und benennen, etwa das Ergebnis eines KI-Agenten-Laufs in einem Fork der Produktion.
- Vor einer riskanten Migration committen, um einen Rollback-Punkt zu erhalten, der sich nicht ändern kann.
- Zwei beliebige Commits mit [`rdc repo diff`](/de/docs/repo-diff) vergleichen.
- Eine geprüfte Arbeitslinie mit [`rdc repo merge`](/de/docs/repo-branching-merge) zurückführen.

Für eine Wegwerfkopie genügt ein einfaches `rdc repo fork`. Commits lohnen sich, wenn ein Zustand benannt oder ausgeliefert werden soll.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Der Fork muss eingebunden sein. Der Commit hält Nachricht, Autor, Zeit und Parent fest, und der Arbeits-Fork läuft unverändert weiter. Das Committen eines unveränderlichen Repositorys wird abgelehnt: Checken Sie es zuerst in einen beschreibbaren Fork aus.

## Branch

```bash
rdc repo branch my-app:work --branch staging
```

Das hält nur einen Namen in der lokalen Config fest. Der Fork braucht mindestens einen Commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Die erste Form checkt einen Commit über seine vollständige GUID aus, die `rdc repo commit` ausgibt. Eine gekürzte GUID wird nicht gefunden. Mit `--from` ist das erste Argument ein Branch-Name auf diesem Arbeits-Fork. Der Checkout ist bei jeder Repository-Größe fast sofort erledigt.

## Den Verlauf durchlaufen

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` liest die beim Commit festgehaltene Parent-Kette, ohne etwas einzubinden, die neuesten zuerst. Das JSON-Ergebnis hat `success`, `start` und ein Array `entries`. Jeder Eintrag hat `guid`, `parent`, `immutable` und, wenn gesetzt, `message`, `author` und `committed_at`.

## Unveränderliche Forks

`rdc repo fork --immutable` legt in einem Schritt einen eingefrorenen Fork an, ohne separaten Commit. Das ist nützlich als Basis, die auf zwei Maschinen identisch sein muss, für die [Delta-Übertragung](/de/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Einschränkungen

- Branch-Namen, `HEAD` und das Reflog liegen in der lokalen Config, nicht auf der Maschine. Das Pushen eines Commits liefert den Commit aus, nicht den Branch-Namen.
- Ein Commit lässt sich nicht einbinden. Checken Sie ihn aus, um ihn auszuführen oder zu bearbeiten.
- Der Verlauf ist eine einzelne Parent-Kette. `log` hält bei einem Commit an, dessen Metadaten auf der abgefragten Maschine fehlen.

## Verwandte Themen

- [Zusammenführen und aufräumen](/de/docs/repo-branching-merge)
- [Delta-Push und -Pull](/de/docs/repo-branching-delta)
- [rdc repo diff](/de/docs/repo-diff)
- [Repositories](/de/docs/repositories)
- [Branching-Tutorial](/de/docs/tutorial-branching)
