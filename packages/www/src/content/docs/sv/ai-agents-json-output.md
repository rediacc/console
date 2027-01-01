---
title: Referens för JSON-utdata
description: Referens för JSON-höljet i utdata från rdc, felfälten, förslag på nästa åtgärd och utdata vid provkörning.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: sv
sourceHash: "baed6a002b65c46c"
---

Alla `rdc`-kommandon kan skriva ut sitt resultat som ett JSON-hölje, så att ett skript eller en AI-agent tolkar en fast struktur i stället för text. Utdata blir JSON automatiskt när `rdc` körs utan terminal (via pipe, i ett underskal eller startat av en agent). Lägg till `--output json` (eller `-o json`) för att tvinga fram det.

## Höljet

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

| Fält | Typ | Beskrivning |
|-------|------|-------------|
| `success` | boolean | Om kommandot slutfördes |
| `command` | string | Kommandots fullständiga sökväg, till exempel `repo up` |
| `data` | object, array eller null | Resultatet när det lyckas, `null` vid fel |
| `errors` | array eller null | Felobjekt vid misslyckande, `null` när det lyckas |
| `warnings` | string[] | Varningar som inte stoppar körningen |
| `metrics` | object | Uppgifter om körningen, till exempel `duration_ms` |

För att spara tokens kan du begränsa resultatet till valda nycklar med `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Fel

Ett misslyckat kommando returnerar `success: false`, `data: null` och ett eller flera felobjekt.

| Fält | Typ | Beskrivning |
|-------|------|-------------|
| `code` | string | Stabil maskinläsbar kod, till exempel `NOT_FOUND` |
| `message` | string | Beskrivning för människor |
| `retryable` | boolean | Om samma kommando kan lyckas vid ett nytt försök |
| `guidance` | string | Tips i fritext (äldre; använd hellre `next`) |
| `next` | object | Strukturerat förslag på nästa åtgärd, finns bara för fel med en definierad återhämtning |

Bara `NETWORK_ERROR`, `RATE_LIMITED` och `API_ERROR` går att försöka igen, liksom `REDIACC_RATE_LIMITED` från den hostade MCP-servern efter det antal sekunder som meddelandet anger. Fel med autentisering, saknade objekt och ogiltiga argument måste rättas först.

### Koder från MCP-verktygsanrop

Resultatet från ett MCP-verktyg har samma felkod i `structuredContent.code`. Utöver koderna i CLI:ts kontrakt ger MCP-lagret fem egna, och den hostade servern lägger till `REDIACC_RATE_LIMITED`.

| Kod | Betydelse |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Behörigheten har gått ut. Resultatet innehåller en `reauthUrl` för en ny. |
| `REDIACC_GRANT_REVOKED` | Behörigheten har återkallats i kontot. |
| `REDIACC_KEY_ROTATED` | Konfigurationsnyckeln har roterats sedan behörigheten gavs, så den måste godkännas på nytt. |
| `POLICY_DENIED` | Tillståndet (opt-in) eller taket i organisationens policy tillåter inte verktyget. |
| `NEEDS_CONFIRMATION` | Anropet kräver användarens bekräftelse innan det körs. |
| `REDIACC_RATE_LIMITED` | Fler än 60 anrop på en minut, eller fler än 5 samtidigt, för en behörighet. Meddelandet anger hur många sekunder du ska vänta. |

En exekverare som kör ett kommando som ändrar konfigurationen kan också svara `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` eller `AUDIT_UNAVAILABLE`, och en session som exekveraren har tappat svarar `EXECUTOR_SESSION_UNKNOWN`. Se [Proxy och exekverare](/sv/docs/proxy-and-executor).

### Strukturerade förslag på nästa åtgärd

För fel som `PRECONDITION_MISMATCH` listar `next` de exakta kommandon som användaren kan erbjudas. En agent återger `next.options[].run` ordagrant och hittar aldrig på egna kommandon.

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

`next.summary` är beslutet på en rad, `next.options[]` innehåller alternativen, och varje alternativ har en `description` och ett `run`-kommando.

### Feltips och återkoppling

Efter ett misslyckat kommando (alla avslutningskoder utom noll, förutom felaktig användning) skriver `rdc` ut `Unexpected? rdc feedback report --last` till stderr. I JSON-utdata läggs samma hänvisning till i `next.options[]`. Tipset visas inte vid felaktig användning eller när `rdc feedback`-kommandon misslyckas. Med `REDIACC_FEEDBACK_HINT=0` stänger du av det.

`rdc feedback report` skriver ut exakt vad som skulle skickas. Inget skickas förrän `--yes` anges eller en person bekräftar.

## Provkörning

Följande kommandon godtar `--dry-run` och redovisar vad som skulle hända med `"dryRun": true` i `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` och `repo sync download`. Andra kommandon som godtar flaggan visas i `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Tolka höljet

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

## Relaterat

- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
- [AGENTS.md-mallen](/sv/docs/agents-md-template)
- [Konfigurera MCP-servern](/sv/docs/ai-agents-mcp)
- [Fjärr-MCP-server](/sv/docs/ai-agents-mcp-remote)
