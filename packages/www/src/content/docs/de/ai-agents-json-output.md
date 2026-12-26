---
title: JSON-Ausgabe-Referenz
description: Referenz zum JSON-Ausgabe-Envelope von rdc, zu Fehlerfeldern, Next-Action-Hinweisen und der Dry-Run-Ausgabe.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: de
sourceHash: "baed6a002b65c46c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Jeder `rdc`-Befehl kann sein Ergebnis als ein JSON-Envelope ausgeben, sodass ein Skript oder ein KI-Agent eine feste Struktur statt Text parst. Die Ausgabe wechselt von selbst auf JSON, wenn `rdc` ohne Terminal läuft (in einer Pipe, in einer Subshell oder von einem Agenten gestartet). Mit `--output json` (oder `-o json`) erzwingen Sie sie.

## Envelope

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Feld | Typ | Beschreibung |
|-------|------|-------------|
| `success` | boolean | Ob der Befehl abgeschlossen wurde |
| `command` | string | Vollständiger Befehlspfad, etwa `repo up` |
| `data` | object, array oder null | Nutzlast bei Erfolg, `null` bei einem Fehler |
| `errors` | array oder null | Fehlerobjekte bei einem Fehlschlag, `null` bei Erfolg |
| `warnings` | string[] | Nicht fatale Warnungen |
| `metrics` | object | Metadaten zur Ausführung, etwa `duration_ms` |

Um den Token-Verbrauch zu senken, begrenzen Sie die Nutzlast mit `--fields` auf ausgewählte Schlüssel:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Fehler

Ein fehlgeschlagener Befehl liefert `success: false`, `data: null` und ein oder mehrere Fehlerobjekte.

| Feld | Typ | Beschreibung |
|-------|------|-------------|
| `code` | string | Stabiler maschinenlesbarer Code, etwa `NOT_FOUND` |
| `message` | string | Beschreibung für Menschen |
| `retryable` | boolean | Ob derselbe Befehl bei einem erneuten Versuch gelingen kann |
| `guidance` | string | Freitext-Hinweis (veraltet, besser `next` verwenden) |
| `next` | object | Strukturierter Hinweis auf die nächste Aktion, nur bei Fehlern mit definiertem Ausweg vorhanden |

Nur `NETWORK_ERROR`, `RATE_LIMITED` und `API_ERROR` lassen sich wiederholen, ebenso `REDIACC_RATE_LIMITED` des gehosteten MCP-Servers nach den Sekunden, die seine Meldung nennt. Bei Fehlern zu Authentifizierung, nicht gefundenen Objekten und ungültigen Argumenten muss zuerst die Ursache behoben werden.

### Codes aus MCP-Tool-Aufrufen

Ein MCP-Tool-Ergebnis trägt denselben Fehlercode in `structuredContent.code`. Zusätzlich zu den Codes des CLI-Vertrags vergibt die MCP-Schicht fünf eigene, und der gehostete Server ergänzt `REDIACC_RATE_LIMITED`.

| Code | Bedeutung |
|------|-----------|
| `REDIACC_GRANT_EXPIRED` | Die Gültigkeit des Grants ist abgelaufen. Das Ergebnis enthält eine `reauthUrl` für einen neuen Grant. |
| `REDIACC_GRANT_REVOKED` | Der Grant wurde im Konto widerrufen. |
| `REDIACC_KEY_ROTATED` | Der Konfigurationsschlüssel wurde seit dem Erstellen des Grants rotiert, daher muss der Grant neu autorisiert werden. |
| `POLICY_DENIED` | Das Opt-in oder die Richtlinienobergrenze der Organisation erlaubt das Tool nicht. |
| `NEEDS_CONFIRMATION` | Der Aufruf braucht die Bestätigung des Benutzers, bevor er ausgeführt wird. |
| `REDIACC_RATE_LIMITED` | Mehr als 60 Aufrufe pro Minute oder mehr als 5 gleichzeitige Aufrufe für einen Grant. Die Meldung nennt die Wartezeit in Sekunden. |

Ein Executor, der einen Befehl mit Konfigurationsänderung ausführt, kann außerdem mit `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` oder `AUDIT_UNAVAILABLE` antworten, und eine Sitzung, die der Executor verloren hat, wird mit `EXECUTOR_SESSION_UNKNOWN` beantwortet. Siehe [Proxy & Executor](/de/docs/proxy-and-executor).

### Strukturierte Next-Action-Hinweise

Bei Fehlern wie `PRECONDITION_MISMATCH` listet `next` die genauen Befehle auf, die dem Nutzer anzubieten sind. Ein Agent gibt `next.options[].run` unverändert weiter und erfindet nie einen eigenen Befehl.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` ist eine einzeilige Entscheidung, `next.options[]` enthält die Alternativen, und jede Option hat eine `description` und einen `run`-Befehl.

### Fehlerhinweis und Feedback

Nach einem fehlgeschlagenen Befehl (jeder Exit-Code ungleich null außer bei einem Aufruffehler) gibt `rdc` `Unexpected? rdc feedback report --last` auf stderr aus. In der JSON-Ausgabe wird derselbe Verweis in `next.options[]` aufgenommen. Bei Aufruffehlern und bei fehlschlagenden `rdc feedback`-Befehlen fehlt der Hinweis. Mit `REDIACC_FEEDBACK_HINT=0` schalten Sie ihn ab.

`rdc feedback report` gibt genau aus, was gesendet würde. Gesendet wird erst, wenn `--yes` übergeben oder eine Person bestätigt.

## Dry Run

Diese Befehle akzeptieren `--dry-run` und melden, was passieren würde, mit `"dryRun": true` in `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` und `repo sync download`. Weitere Befehle, die es akzeptieren, stehen in `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Envelope parsen

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Verwandte Themen

- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
- [AGENTS.md-Vorlage](/de/docs/agents-md-template)
- [MCP-Server einrichten](/de/docs/ai-agents-mcp)
- [Remote-MCP-Server](/de/docs/ai-agents-mcp-remote)
