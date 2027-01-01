---
title: Sicherheit & Schutzmaßnahmen für KI-Agenten
description: >-
  Wie Rediacc verhindert, dass KI-Coding-Assistenten Secrets preisgeben,
  Zugangsdaten überschreiben oder Rechte ausweiten: eine Entscheidung für jede
  Oberfläche, eine Zustimmung plus eine Richtlinienobergrenze und ein
  Audit-Log mit Hash-Kette.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: de
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Wenn Claude Code, Cursor, Gemini CLI, Copilot CLI oder ein ähnlicher Assistent `rdc` steuert, erkennt die CLI das und wendet strengere Regeln an als bei einem Menschen an der Tastatur. Die Schutzmaßnahmen halten auch dann, wenn der Agent versucht, sich herauszureden.

## Was Agenten können und was nicht

- **Erlaubt:** Config mit geschwärzten Secrets lesen (`config show`, `config field get`) sowie `config field set`, wenn sich nur öffentliche Felder ändern oder das richtige `--current` mitgegeben wird.
- **Abgelehnt, mit Alternative für den Menschen:** jedes `--reveal` (stattdessen `--digest`) und `term connect <machine>` ohne Repository (ein Repository forken und sich mit dem Fork verbinden).
- **Abgelehnt, ohne Ausnahme:** `config edit` in jeder Form, `config field rotate`, das Wiederherstellen des Backups einer Config und `vault disable`. Ebenso das Ändern der Richtlinie, des Account-Servers, der Verknüpfung mit dem Config-Store, der Adresse eines KI-Anbieters, der Quelle eines Cloud-Provider-Moduls oder des Pfads zu dem Programm, das rdc auf Maschinen installiert. Das erledigt ein Mensch an einem Terminal.
- **Ohne Zustimmung abgelehnt:** die Änderung eines Grand-Repositorys (Produktion), jede Änderung daran, wer sich an einer Maschine anmelden darf (`config access`, `machine access`), sowie Lifecycle-Operationen für Cluster oder Datastores.

Jede Ablehnung wird ins [Audit-Log](/de/docs/ai-agents-safety-audit) geschrieben. Für das Bearbeiten der ganzen Config gibt es keinen Weg für Agenten, weil die Config den Datenträgerschlüssel jedes Repositorys enthält.

## Wie Agenten erkannt werden

Die CLI behandelt einen Prozess als Agenten, wenn `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` oder `COPILOT_CLI` den Wert `1` hat oder `CURSOR_TRACE_ID` gesetzt ist, in der eigenen Umgebung oder unter Linux in der Umgebung eines beliebigen Elternprozesses. So wird auch ein Agent erkannt, der seine eigenen Variablen löscht. Die Erkennung lässt sich nicht abschalten, und Remote-MCP-Aufrufe zählen immer als Agentenaufrufe.

## Eine Entscheidung: Zustimmung und Richtlinienobergrenze

Die CLI, beide MCP-Server, `rdc --proxy` und die Web-Konsole teilen eine Entscheidung, daher lehnen sie dasselbe ab und erlauben dasselbe. Ein Agent handelt nur, wo beide Bedingungen erfüllt sind.

1. **Die Richtlinienobergrenze.** Die Organisationsrichtlinie, eingeengt durch die Teamrichtlinie, entscheidet, welche Befehle, Maschinen und Repositories ein Aufrufer nutzen darf und ob Änderungen an Grand-Repositories und Cluster-Operationen überhaupt erlaubt sind. Ohne Richtliniendatensatz dürfen Owner und Admins handeln, Member nicht. Über den Befehlsdienst braucht eine Änderung an einer Original-App dann den Passkey eines Menschen für genau diesen Schritt. Keine verbundene KI nimmt eine solche Änderung vor, und auch keine Aufgabe, die ohne Menschen läuft. Nur Owner und Admins schreiben die Organisationsrichtlinie einer gespeicherten Config, ein Team-Admin kann auch die Richtlinie seines Teams schreiben, und eine lokale Config-Datei kann eine eigene Richtlinie enthalten, die `rdc` nur einen Menschen ändern lässt ([Sicherheitsmodell](/de/docs/security-model#policy)).
2. **Die Zustimmung des Menschen.** Innerhalb der Obergrenze benennt ein Mensch das Grand-Repository oder den Cluster, den der Agent ändern darf.
   - **Lokale Agenten:** Exportieren Sie `REDIACC_ALLOW_GRAND_REPO` (Repository-Namen oder `*`) oder `REDIACC_ALLOW_CLUSTER_OPS` (Cluster-Namen oder `*`) im Terminal und starten Sie dann den Agenten. Eine Variable, die der Agent mitten in der Sitzung setzt, zählt nicht.
   - **Remote-Agenten:** Die Zustimmungen sind Teil des Grants ([Remote-MCP-Server](/de/docs/ai-agents-mcp-remote)).

Eine Zustimmung erweitert die Obergrenze nie. Forks brauchen keine Zustimmung, und ein Repository, das die CLI nicht identifizieren kann, zählt als Grand.

Unter Windows ist die Prüfung schwächer als unter Linux und macOS. Kann die CLI eine Zustimmung nicht verifizieren, lehnt sie diese ab und meldet, dass die Verifizierung nicht verfügbar war. Eine Neuinstallation von `rdc` behebt das.

Eine destruktive Änderung an einem Grand-Repository, etwa `repo delete`, fragt weiterhin zuerst nach: Ein MCP-Client zeigt eine Abfrage, und in der CLI führt der Mensch den Befehl mit `--confirm-grand <repo>` erneut aus.

Jede Ablehnung trägt einen stabilen Fehlercode wie `POLICY_DENIED`, `GRAND_REPO_DENIED` oder `AGENT_OPT_IN_MISSING`, sodass ein Skript anhand des Codes verzweigen kann ([JSON-Ausgabe](/de/docs/ai-agents-json-output)).

## Grenzen des Verhaltensmodells

Die Schutzmaßnahmen sind verhaltensbasiert, nicht kryptografisch. Ein Agent, der als derselbe Nutzer wie die Config-Datei läuft, kann die Datei direkt lesen und ändern, ihre lokale Richtlinie eingeschlossen. Für kryptografische Durchsetzung dient der [verschlüsselte Config-Store](/de/docs/config-storage), in dem der Server einen Schreibvorgang ablehnt, dessen `--current`-Vorbedingung nicht stimmt.

## Was Rediacc nicht isoliert

Die Schutzmaßnahmen schützen die eigenen Ressourcen von Rediacc, nicht Dienste Dritter, deren Zugangsdaten in einem Repository liegen. Ein Fork kopiert die Platte des Originals, `.env`-Dateien eingeschlossen. Siehe [Secrets, Schwärzung und Forks](/de/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Verwandte Themen

- [Secrets und Schwärzung](/de/docs/ai-agents-safety-secrets)
- [Audit-Log](/de/docs/ai-agents-safety-audit)
- [MCP-Server einrichten](/de/docs/ai-agents-mcp)
- [Sicherheitsmodell](/de/docs/security-model)
