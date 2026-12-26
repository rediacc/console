---
title: Reference for JSON-output
description: Reference for rdc's JSON-outputkonvolut, fejlfelter, forslag til næste handling og output fra prøvekørsler.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: da
sourceHash: "baed6a002b65c46c"
---

Alle `rdc`-kommandoer kan udskrive deres resultat som én JSON-konvolut, så et script eller en AI-agent læser en fast struktur i stedet for tekst. Output skifter selv til JSON, når `rdc` kører uden terminal (med pipe, i en subshell eller startet af en agent). Tilføj `--output json` (eller `-o json`) for at gennemtvinge det.

## Konvolut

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

| Felt | Type | Beskrivelse |
|-------|------|-------------|
| `success` | boolean | Om kommandoen blev gennemført |
| `command` | string | Kommandoens fulde sti, for eksempel `repo up` |
| `data` | object, array eller null | Indhold ved succes, `null` ved fejl |
| `errors` | array eller null | Fejlobjekter ved fejl, `null` ved succes |
| `warnings` | string[] | Advarsler, der ikke stopper kommandoen |
| `metrics` | object | Oplysninger om kørslen, for eksempel `duration_ms` |

Vil du spare tokens, kan du begrænse indholdet til udvalgte nøgler med `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Fejl

En mislykket kommando returnerer `success: false`, `data: null` og et eller flere fejlobjekter.

| Felt | Type | Beskrivelse |
|-------|------|-------------|
| `code` | string | Stabil maskinlæsbar kode, for eksempel `NOT_FOUND` |
| `message` | string | Beskrivelse, der kan læses af mennesker |
| `retryable` | boolean | Om den samme kommando kan lykkes ved et nyt forsøg |
| `guidance` | string | Tip i fritekst (ældre felt; brug helst `next`) |
| `next` | object | Struktureret forslag til næste handling, findes kun ved fejl med en defineret udbedring |

Kun `NETWORK_ERROR`, `RATE_LIMITED` og `API_ERROR` kan forsøges igen, og det samme gælder den hostede MCP-servers `REDIACC_RATE_LIMITED` efter det antal sekunder, som meddelelsen nævner. Fejl om godkendelse, manglende ressourcer og ugyldige argumenter skal rettes først.

### Koder fra MCP-værktøjskald

Resultatet af et MCP-værktøj har den samme fejlkode i `structuredContent.code`. Ud over koderne i CLI-kontrakten udløser MCP-laget fem egne koder, og den hostede server tilføjer `REDIACC_RATE_LIMITED`.

| Kode | Betydning |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Tilladelsen er udløbet. Resultatet indeholder en `reauthUrl` til en ny. |
| `REDIACC_GRANT_REVOKED` | Tilladelsen er tilbagekaldt i kontoen. |
| `REDIACC_KEY_ROTATED` | Konfigurationsnøglen er udskiftet, siden tilladelsen blev givet, så tilladelsen skal godkendes igen. |
| `POLICY_DENIED` | Tilvalget eller loftet i organisationens politik tillader ikke værktøjet. |
| `NEEDS_CONFIRMATION` | Kaldet kræver brugerens bekræftelse, før det køres. |
| `REDIACC_RATE_LIMITED` | Mere end 60 kald på et minut eller mere end 5 samtidig for én tilladelse. Meddelelsen angiver, hvor mange sekunder du skal vente. |

En executor, der kører en kommando, som ændrer konfigurationen, kan også svare `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` eller `AUDIT_UNAVAILABLE`, og en session, som executoren har mistet, svarer `EXECUTOR_SESSION_UNKNOWN`. Se [Proxy og executor](/da/docs/proxy-and-executor).

### Strukturerede forslag til næste handling

Ved fejl som `PRECONDITION_MISMATCH` viser `next` de præcise kommandoer, som brugeren skal tilbydes. En agent videregiver `next.options[].run` ordret og opfinder aldrig sin egen kommando.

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

`next.summary` er beslutningen på én linje, `next.options[]` indeholder alternativerne, og hver mulighed har en `description` og en `run`-kommando.

### Fejltip og feedback

Efter en mislykket kommando (enhver exitkode forskellig fra nul, bortset fra en brugsfejl) udskriver `rdc` `Unexpected? rdc feedback report --last` til stderr. I JSON-output føjes den samme henvisning til `next.options[]`. Tippet vises ikke ved brugsfejl og ikke for mislykkede `rdc feedback`-kommandoer. Du slår det fra med `REDIACC_FEEDBACK_HINT=0`.

`rdc feedback report` udskriver præcis det, der ville blive sendt. Intet sendes, før `--yes` angives, eller en person bekræfter.

## Prøvekørsel

Disse kommandoer accepterer `--dry-run` og viser, hvad der ville ske, med `"dryRun": true` i `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` og `repo sync download`. Andre kommandoer, der accepterer flaget, er nævnt i `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Læs konvolutten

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

## Relateret

- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
- [AGENTS.md-skabelon](/da/docs/agents-md-template)
- [Opsætning af MCP-serveren](/da/docs/ai-agents-mcp)
- [Fjern-MCP-server](/da/docs/ai-agents-mcp-remote)
