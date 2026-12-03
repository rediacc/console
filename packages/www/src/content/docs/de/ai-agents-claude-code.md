---
title: Claude-Code-Einrichtung
description: Schritt-für-Schritt-Anleitung, um Claude Code für die autonome Verwaltung von Rediacc-Infrastruktur einzurichten.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: de
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code arbeitet über die `rdc`-CLI mit Rediacc. Eine Projektdatei gibt ihm Befehle und Regeln einmalig vor, und die CLI erkennt Claude Code als Agenten und wendet die [Schutzmaßnahmen für Agenten](/de/docs/ai-agents-safety) an: Sensible Änderungen brauchen `--current`, `rdc config edit` wird abgelehnt, und Grand-Repositories bleiben geschlossen, solange sich kein Mensch dafür entscheidet.

## Einrichten

1. Installieren Sie die CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Kopieren Sie die [AGENTS.md-Vorlage](/de/docs/agents-md-template) als `CLAUDE.md` in das Projektstammverzeichnis.
3. Starten Sie Claude Code im Projektverzeichnis. Es liest `CLAUDE.md` beim Start und behält die Datei als Kontext.

Eine minimale `CLAUDE.md` braucht die gängigen Operationen und drei Regeln:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Schreibgeschützte Befehle vorab freigeben

Claude Code fragt vor jedem `rdc`-Aufruf um Erlaubnis. Damit die Nachfrage bei reinen Lesebefehlen entfällt, erlauben Sie diese Muster in den Claude-Code-Einstellungen:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Lassen Sie `rdc repo up` und `rdc repo delete` ungelistet, damit Claude Code jedes Mal nachfragt.

## Beispielaufgaben

Maschine prüfen: Fragen Sie nach dem Status von `prod-1`. Claude Code führt `rdc machine status prod-1 -o json` aus und liest Maschine, Repositories, Container und Dienste.

Repository bereitstellen:

1. Bitten Sie darum, `mail` auf `prod-1` bereitzustellen.
2. Claude Code zeigt mit `rdc repo up mail@prod-1 --dry-run -o json` eine Vorschau.
3. Nach der Freigabe führt es `rdc repo up mail@prod-1 --yes` aus.

Einen fehlerhaften Container diagnostizieren:

1. Claude Code listet die Container-Zustände mit `rdc machine status prod-1 --containers -o json --fields name,status,repository` auf.
2. Es liest die letzten Logs mit `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Dateien synchronisieren: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` zeigt eine Vorschau, derselbe Befehl ohne `--dry-run` überträgt.

## Tipps

- Claude Code läuft ohne Terminal, die Ausgabe ist daher schon JSON, und `-o json` ist optional.
- Mit `rdc --help-all` kann Claude Code jeden Befehl entdecken.
- `--fields` hält den Kontextverbrauch niedrig, wenn nur einzelne Schlüssel zählen.
- Schlägt eine Voraussetzung fehl, gibt Claude Code den Befehl aus dem Feld `next.options[].run` des Fehlers an den Nutzer weiter.

## Verwandte Themen

- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
- [MCP-Server einrichten](/de/docs/ai-agents-mcp)
- [JSON-Ausgabe-Referenz](/de/docs/ai-agents-json-output)
