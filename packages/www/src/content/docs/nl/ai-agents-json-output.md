---
title: Referentie voor JSON-uitvoer
description: Referentie voor de JSON-envelop van rdc-uitvoer, foutvelden, hints voor de volgende actie en dry-run-uitvoer.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: nl
sourceHash: "baed6a002b65c46c"
---

Elke `rdc`-opdracht kan het resultaat als één JSON-envelop tonen, zodat een script of AI-agent een vaste structuur inleest in plaats van tekst. De uitvoer schakelt vanzelf over op JSON wanneer `rdc` zonder terminal draait (via een pipe, in een subshell of gestart door een agent). Voeg `--output json` (of `-o json`) toe om dit af te dwingen.

## Envelop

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

| Veld | Type | Beschrijving |
|-------|------|-------------|
| `success` | boolean | Of de opdracht is voltooid |
| `command` | string | Volledig opdrachtpad, zoals `repo up` |
| `data` | object, array of null | Inhoud bij succes, `null` bij een fout |
| `errors` | array of null | Foutobjecten bij mislukking, `null` bij succes |
| `warnings` | string[] | Niet-fatale waarschuwingen |
| `metrics` | object | Metagegevens over de uitvoering, zoals `duration_ms` |

Beperk de inhoud tot gekozen sleutels met `--fields` om minder tokens te gebruiken:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Fouten

Een mislukte opdracht geeft `success: false`, `data: null` en een of meer foutobjecten terug.

| Veld | Type | Beschrijving |
|-------|------|-------------|
| `code` | string | Stabiele, machineleesbare code, zoals `NOT_FOUND` |
| `message` | string | Leesbare beschrijving |
| `retryable` | boolean | Of dezelfde opdracht bij een nieuwe poging kan slagen |
| `guidance` | string | Hint in vrije tekst (verouderd; gebruik liever `next`) |
| `next` | object | Gestructureerde hint voor de volgende actie, alleen aanwezig bij fouten met een vastgelegde oplossing |

Alleen `NETWORK_ERROR`, `RATE_LIMITED` en `API_ERROR` kunnen opnieuw worden geprobeerd, net als `REDIACC_RATE_LIMITED` van de gehoste MCP-server na het aantal seconden dat de melding noemt. Bij authenticatiefouten, niet gevonden objecten en ongeldige argumenten moet u eerst de oorzaak verhelpen.

### Codes van MCP-toolaanroepen

Het resultaat van een MCP-tool heeft dezelfde foutcode in `structuredContent.code`. Naast de codes van het CLI-contract geeft de MCP-laag vijf eigen codes, en de gehoste server voegt `REDIACC_RATE_LIMITED` toe.

| Code | Betekenis |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | De machtiging is verlopen. Het resultaat bevat een `reauthUrl` voor een nieuwe. |
| `REDIACC_GRANT_REVOKED` | De machtiging is in het account ingetrokken. |
| `REDIACC_KEY_ROTATED` | De configuratiesleutel is geroteerd sinds de machtiging is verleend, dus de machtiging moet opnieuw worden geautoriseerd. |
| `POLICY_DENIED` | De opt-in of de grens in het beleid van de organisatie staat de tool niet toe. |
| `NEEDS_CONFIRMATION` | De aanroep heeft de bevestiging van de gebruiker nodig voordat deze wordt uitgevoerd. |
| `REDIACC_RATE_LIMITED` | Meer dan 60 aanroepen in een minuut, of meer dan 5 tegelijk, voor één machtiging. De melding noemt het aantal seconden dat u moet wachten. |

Een executor die een opdracht uitvoert die de configuratie wijzigt, kan ook `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` of `AUDIT_UNAVAILABLE` antwoorden, en voor een sessie die de executor is kwijtgeraakt antwoordt hij `EXECUTOR_SESSION_UNKNOWN`. Zie [Proxy en executor](/nl/docs/proxy-and-executor).

### Gestructureerde hints voor de volgende actie

Bij fouten zoals `PRECONDITION_MISMATCH` noemt `next` precies de opdrachten die aan de gebruiker moeten worden voorgelegd. Een agent geeft `next.options[].run` letterlijk door en bedenkt nooit een eigen opdracht.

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

`next.summary` is een beslissing in één regel, `next.options[]` bevat de alternatieven, en elke optie heeft een `description` en een `run`-opdracht.

### Hint bij mislukking en feedback

Na een mislukte opdracht (elke afsluitcode ongelijk aan nul, behalve bij een gebruiksfout) schrijft `rdc` `Unexpected? rdc feedback report --last` naar stderr. In JSON-uitvoer wordt dezelfde verwijzing toegevoegd aan `next.options[]`. De hint ontbreekt bij gebruiksfouten en bij mislukte `rdc feedback`-opdrachten. Met `REDIACC_FEEDBACK_HINT=0` zet u de hint uit.

`rdc feedback report` toont precies wat er zou worden verzonden. Er wordt niets verzonden voordat `--yes` wordt meegegeven of iemand bevestigt.

## Dry run

Deze opdrachten accepteren `--dry-run` en melden wat er zou gebeuren met `"dryRun": true` in `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` en `repo sync download`. Andere opdrachten die deze optie accepteren, staan vermeld in `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## De envelop inlezen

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

## Gerelateerd

- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
- [AGENTS.md-sjabloon](/nl/docs/agents-md-template)
- [MCP-server instellen](/nl/docs/ai-agents-mcp)
- [Externe MCP-server](/nl/docs/ai-agents-mcp-remote)
