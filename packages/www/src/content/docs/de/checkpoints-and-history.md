---
title: "Checkpoints und Verlauf"
description: "Was ein Checkpoint sichert, wie Sie Verlauf und Änderungen lesen, wie Sie auf einer neuen Kopie zurückgehen und was jeder Checkpoint in Ihrem Tarif kostet."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: de
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Checkpoints und Verlauf

Ein **Checkpoint** ist ein gesicherter Zustand eines ganzen Repositorys: die Anwendung, ihre Datenbank und ihre Dateien zusammen. `rdc repo commit` erstellt ihn bei jeder Repository-Größe im Nu, denn ein Checkpoint teilt alle unveränderten Daten mit der Arbeitskopie. Checkpoints geben einem Operator oder einem KI-Agenten, der für ihn arbeitet, einen lesbaren Verlauf, eine Möglichkeit zu sehen, was sich geändert hat, und einen sicheren Weg zurück.

## Was ein Checkpoint ist

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Die Arbeitskopie muss eingebunden sein und darf laufen. Der Checkpoint hält eine Nachricht, einen Autor, die Zeit und seinen Parent-Checkpoint fest, sodass Checkpoints einen Verlauf bilden. Die Arbeitskopie läuft unverändert weiter. Der Befehl gibt die GUID des Checkpoints aus und vermerkt in der lokalen Config, wo der Checkpoint liegt.

Ein Checkpoint ist schreibgeschützt. Er lässt sich weder einbinden noch starten, und nichts kann ihn nachträglich ändern. Genau das macht ihn zu einem verlässlichen Punkt für die Rückkehr. Um einen Checkpoint auszuführen oder zu bearbeiten, checken Sie ihn in eine neue Kopie aus (siehe [Zurückgehen](#go-back)).

## Absturzkonsistent

Ein Checkpoint einer laufenden Anwendung ist absturzkonsistent: Er enthält, was ein plötzlicher Stromausfall auf der Festplatte hinterlassen würde. Datenbanken mit Journal oder Write-Ahead-Log (PostgreSQL, MySQL, SQLite und die meisten anderen) erholen sich beim nächsten Start von diesem Zustand, wie nach einem Stromausfall. Schreibvorgänge, die noch im Arbeitsspeicher der Anwendung liegen, sind nicht im Checkpoint. Für einen vollständig ruhenden Zustand stoppen Sie die Anwendung vor dem Commit mit `rdc repo down`.

## Den Verlauf lesen

```bash
rdc repo log my-app:work
```

`log` listet die Checkpoints hinter einer Arbeitskopie auf, die neuesten zuerst, jeweils mit Nachricht, Autor und Zeit. Es liest nur die Verlaufsdaten, entsperrt also nichts und bleibt schnell, egal wie viele Checkpoints es gibt.

## Sehen, was sich geändert hat

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` listet die Dateien auf, die zwischen zwei verwandten Zuständen hinzugefügt, geändert, gelöscht oder umbenannt wurden, etwa zwischen einem Checkpoint und der Arbeitskopie oder zwischen zwei Checkpoints. Es arbeitet, ohne die Daten des Repositorys zu lesen. Der Aufwand richtet sich daher nach dem Umfang der Änderung, nicht nach der Größe des Repositorys. `--content <path>` zeigt einen zeilenweisen Diff einer Textdatei. Alle Optionen finden Sie unter [rdc repo diff](/de/docs/repo-diff).

## Zurückgehen

Zurückgehen überschreibt nie etwas. `checkout` kopiert einen Checkpoint in eine **neue** beschreibbare Kopie, und die Arbeitskopie sowie jeder Checkpoint bleiben, wie sie waren:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Das erste Argument ist ein Branch-Name auf der Arbeitskopie (siehe [Branch-Namen](#branch-names)) oder, ohne `--from`, die vollständige GUID eines Checkpoints, wie `rdc repo commit` und `rdc repo log` sie ausgeben. In der Form `<guid>@<machine>` nennt sie auch die Maschine, auf der der Checkpoint liegt. Starten Sie die neue Kopie, prüfen Sie sie und behalten oder löschen Sie sie. Soll sie die Produktion ersetzen, macht `rdc repo promote my-app:rollback-test` sie zum Produktions-Repository. Promote ist destruktiv, weil es ersetzt, was die Produktion enthält. Es ändert also ein Grand-Repository und verlangt immer eine Freigabe, nämlich ein Antippen des Passkeys, wenn die Config in [Config Storage](/de/docs/config-storage) liegt.

## Zusammenführen

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Das Zusammenführen ist bewusst grob. Ohne `--resolve` übernimmt das Ziel den gesamten Quellzustand. Mit `--resolve ours` oder `--resolve theirs` kommen Dateien, die auf einer Seite geändert wurden, von dieser Seite, und Dateien, die auf beiden Seiten geändert wurden, werden vollständig von der Seite übernommen, die das Flag nennt. Es gibt keine zeilenweisen Merges und keine Konfliktmarkierungen. Siehe [Commits zusammenführen und aufräumen](/de/docs/repo-branching-merge).

## Aufräumen

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nichts wird automatisch entfernt: Es gibt keine Aufbewahrungsrichtlinie. Ein Checkpoint belegt nur für die Daten Platz, die sich nach ihm geändert haben, doch das summiert sich, sodass der Speicherbedarf mit jedem Checkpoint wächst, bis `gc` läuft. `gc` löscht die Checkpoints, die weder ein Branch-Name noch `HEAD` erreicht, und das nur mit `--apply`. Was ein Promote ersetzt hat, die mit `pre-promote-` gekennzeichneten Einträge, lässt es unangetastet.

## Branch-Namen

```bash
rdc repo branch my-app:work --branch before-migration
```

Ein Branch-Name zeigt auf den neuesten Checkpoint einer Arbeitskopie, sodass `checkout` ihn statt einer GUID verwenden kann. Branch-Namen, `HEAD` und die Aufzeichnung früherer Positionen liegen in der lokalen CLI-Config, nicht auf der Maschine. Das ist dieselbe Aufteilung, die Git zwischen Objekten und Refs macht. Wer einen Checkpoint auf eine andere Maschine pusht, liefert den Checkpoint aus, nicht seine Branch-Namen.

## Für KI-Agenten

Der [MCP-Server](/de/docs/ai-agents-mcp) bietet dieselben Operationen als Tools an: `repo_commit`, `repo_log`, `repo_diff` und `repo_checkout`. Ein Agent kann vor einem riskanten Schritt einen Checkpoint erstellen, lesen, was seine Arbeit geändert hat, und von einem Checkpoint aus auf einer neuen Kopie neu beginnen, ohne die Produktion anzutasten. Änderungen an einem Produktions-Repository bleiben abgelehnt, solange kein Mensch zustimmt; siehe [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety).

## Was ein Checkpoint kostet

Jeder Checkpoint ist ein neues Repository mit eigener Lizenz, und dasselbe gilt für jeden Checkout.

- **Mit einem Konto** (Kostenloses Konto oder bezahlter Tarif) belegt jeder Checkpoint und jeder Checkout ein Server-Setup aus dem monatlichen Kontingent des Tarifs. Die [Tariflimits](/de/docs/subscription-licensing) nennen die Setups pro Monat. Ein Checkpoint belegt genau ein Setup, und eine spätere Verlängerung seiner Lizenz belegt keines.
- **Checkpoints zählen nicht zum Repository-Limit.** Das Limit zählt nur Original-Repositories, sodass auch ein langer Verlauf einen Tarif nie darüber hinaus treibt.
- **Ohne Konto** (die Kostenlose Lizenz) belegt jeder Checkpoint und jeder Checkout eine der 3 Kostenlosen Lizenzen, die eine Maschine gleichzeitig halten darf, jede 48 Stunden gültig.

Mehr Checkpoints sind ein Grund für einen bezahlten Tarif: Das größere Setup-Kontingent deckt häufige Checkpoints ab, zum Beispiel einen vor jedem Agentenlauf.

**Verwandte Themen:** [Git-ähnliches Branching](/de/docs/repo-branching), [rdc repo diff](/de/docs/repo-diff), [Branching-Tutorial](/de/docs/tutorial-branching), [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety).
