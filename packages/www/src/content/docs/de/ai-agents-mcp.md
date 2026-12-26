---
title: MCP-Server einrichten
description: KI-Agenten über den Model-Context-Protocol-Server (MCP) mit der Rediacc-Infrastruktur verbinden.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: de
sourceHash: "ecf6d46229043e2b"
sourceCommit: "83e44bfe75179c0638e5226c62127e9399c783a0"
---

Das Model Context Protocol (MCP) lässt einen KI-Agenten `rdc`-Operationen als Tools aufrufen, statt Shell-Befehle zu tippen. Rediacc bietet zwei MCP-Server aus einer gemeinsamen Tool-Registry: einen lokalen Server, der auf dem Rechner des Nutzers läuft, und einen Remote-Server, der pro Agent einen Grant bereitstellt.

| Server | Transport | Start mit | Tools |
|---|---|---|---|
| Local | stdio | `rdc mcp serve`, vom Agenten gestartet | Alle Tools |
| Remote | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Alle außer den [rein lokalen Tools](/de/docs/ai-agents-mcp-tools#local-only-tools) |

Der lokale Server setzt ein installiertes `rdc` mit mindestens einer konfigurierten Maschine voraus. Der Remote-Server braucht einen Grant für eine Config.

## Lokaler Server

`rdc mcp serve` startet einen MCP-Server über stdio. Der Agent startet ihn als Unterprozess, und jeder Tool-Aufruf führt den passenden `rdc`-Befehl mit der vorhandenen Konfiguration und den vorhandenen SSH-Schlüsseln aus. Zwischen den Aufrufen bleibt nichts erhalten.

### Claude Code

1. Fügen Sie den Server in die `.mcp.json` des Projekts ein:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Für eine benannte Config hängen Sie `"--config", "production"` an `args` an.
3. Starten Sie Claude Code neu, damit es den Server lädt.

### Cursor

1. Öffnen Sie Settings, dann MCP Servers, dann Add Server.
2. Setzen Sie den Namen auf `rdc`, den Befehl auf `rdc mcp serve` und den Transport auf stdio.

### Optionen

| Option | Standard | Beschreibung |
|--------|---------|-------------|
| `--config <name>` | Standard-Config | Benannte Config für jeden Befehl |
| `--timeout <ms>` | `120000` | Befehls-Timeout in Millisekunden |

Ein Befehl, der sein Zeitfenster überschreitet, gibt ein Job-Handle zurück. Der Agent verfolgt es mit `job_wait` und `job_logs`, bis der Job beendet ist.

## Remote-Server

Pro Region läuft ein MCP-Server. Jeder Agent verbindet sich mit der URL eines Grants, der eine Config, ein Ablaufdatum und einen Scope festlegt: ein Nur-Lesen-Flag, eine Tool-Allowlist sowie Namensmuster für Maschinen und Repositories. Interaktive Clients wie claude.ai melden sich per OAuth an, und Headless-Agenten senden ein Agent-Bearer-Token. Zugangsdaten, Token-Laufzeiten, Regionen und Rate-Limits stehen unter [Remote-MCP-Server](/de/docs/ai-agents-mcp-remote).

## Tools

Die [Tool-Referenz](/de/docs/ai-agents-mcp-tools) listet jedes Tool mit seiner Beschreibung und der Angabe, ob es destruktiv ist, sowie Beispielgespräche.

Beim Verbinden sendet der Server dem Agenten eine kurze Einführung: was ein Original und ein Fork sind, was diese Verbindung darf und was nach einer Ablehnung zu tun ist. Das Tool `help` durchsucht alle `rdc`-Befehle und die englische Dokumentation. Es antwortet mit der genauen Befehlszeile, dem Tool, das sie ausführt, falls es eines gibt, und der Dokumentationsseite. Jede Verbindung hat es, und es ändert nichts.

Manche KI-Apps laden alle Tools eines Servers auf einmal. Wählen Sie für diese beim Erstellen des Grants **Die 20 wichtigsten Werkzeuge eintragen**. Apps, die Tools bei Bedarf nachschlagen, arbeiten mit der vollständigen Liste am besten.

Ein abgelehnter Aufruf sagt, was fehlt, und nennt den Befehl oder die Seite, wo ein Mensch etwas tun kann.

## Sicherheit

Grand-Repositories (Originale) bleiben für einen Agenten geschlossen, solange sich kein Mensch vor dem Start des Agenten dafür entscheidet, und das nur dort, wo die Organisationsrichtlinie es erlaubt. Forks brauchen keine Zustimmung.

1. Exportieren Sie die Zustimmung im Terminal, bevor Sie den Agenten starten, der den Server hostet:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Starten Sie den Agenten aus demselben Terminal.

Eine Variable, die der Agent mitten in der Sitzung setzt, zählt nicht. Secrets pro Repository lassen sich als Digests lesen, aber nie über MCP schreiben: Der Agent gibt den Befehl aus dem Feld `next.options[].run` des Fehlers an den Menschen weiter. Siehe [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety) und [Repositories](/de/docs/repositories-secrets).

Text, den ein Agent liest, etwa eine Datei oder ein Log, kann eine Anweisung enthalten, die jemand anderes geschrieben hat. In einem Fork kann der Agent sie befolgen, ohne dass ein Mensch gefragt wird, und ein Fork enthält eine Kopie der Daten des Originals. Verwenden Sie für einen Agenten, der Dateien aus nicht vertrauenswürdiger Quelle liest, den Remote-Server mit einem Nur-Lesen-Grant. Er lehnt jede Änderung ab, und der Agent kann keinen eigenen Befehl in einem Repository ausführen. Den eigenen Health-Check des Repositorys kann er starten.

## Verwandte Themen

- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
- [Claude-Code-Einrichtung](/de/docs/ai-agents-claude-code)
- [JSON-Ausgabe-Referenz](/de/docs/ai-agents-json-output)
