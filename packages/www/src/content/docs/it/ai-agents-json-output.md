---
title: Riferimento dell'output JSON
description: Riferimento per l'envelope di output JSON di rdc, i campi di errore, i suggerimenti sulle azioni successive e l'output di dry run.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: it
sourceHash: "5875edb26f7dbcfc"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Ogni comando `rdc` può stampare il proprio risultato come un unico envelope JSON, così uno script o un agente AI analizza una struttura fissa invece di testo. L'output passa a JSON da solo quando `rdc` gira senza terminale (in pipe, in una subshell o avviato da un agente). Aggiungi `--output json` (o `-o json`) per forzarlo.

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

| Campo | Tipo | Descrizione |
|-------|------|-------------|
| `success` | boolean | Indica se il comando è stato completato |
| `command` | string | Percorso completo del comando, come `repo up` |
| `data` | object, array o null | Payload in caso di successo, `null` in caso di errore |
| `errors` | array o null | Oggetti di errore in caso di fallimento, `null` in caso di successo |
| `warnings` | string[] | Avvisi non bloccanti |
| `metrics` | object | Metadati di esecuzione come `duration_ms` |

Per ridurre il consumo di token, limita il payload alle chiavi scelte con `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Errori

Un comando fallito restituisce `success: false`, `data: null` e uno o più oggetti di errore.

| Campo | Tipo | Descrizione |
|-------|------|-------------|
| `code` | string | Codice stabile leggibile dalle macchine, come `NOT_FOUND` |
| `message` | string | Descrizione leggibile da una persona |
| `retryable` | boolean | Indica se lo stesso comando può riuscire se ripetuto |
| `guidance` | string | Suggerimento in testo libero (legacy; meglio `next`) |
| `next` | object | Suggerimento strutturato sull'azione successiva, presente solo per gli errori con un recupero definito |

Solo `NETWORK_ERROR`, `RATE_LIMITED` e `API_ERROR` sono ripetibili. Gli errori di autenticazione, di risorsa non trovata e di argomento non valido richiedono prima una correzione.

### Suggerimenti strutturati sull'azione successiva

Per errori come `PRECONDITION_MISMATCH`, `next` elenca i comandi esatti da proporre all'utente. Un agente riporta `next.options[].run` alla lettera e non inventa mai un comando proprio.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Re-read current digest, then retry with --current",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` è una decisione in una riga, `next.options[]` contiene le alternative e ogni opzione ha una `description` e un comando `run`.

### Suggerimento dopo un errore e feedback

Dopo un comando fallito (qualsiasi uscita diversa da zero tranne un errore d'uso), `rdc` stampa su stderr `Unexpected? rdc feedback report --last`. Nell'output JSON lo stesso rimando si aggiunge a `next.options[]`. Il suggerimento è assente per gli errori d'uso e per i comandi `rdc feedback` che falliscono. Impostando `REDIACC_FEEDBACK_HINT=0` lo si disattiva.

`rdc feedback report` stampa esattamente ciò che verrebbe inviato. Non viene inviato nulla finché non si passa `--yes` o una persona non conferma.

## Dry run

Questi comandi accettano `--dry-run` e riportano cosa accadrebbe con `"dryRun": true` in `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` e `repo sync download`. Gli altri comandi che lo accettano sono elencati in `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Analizzare l'envelope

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

## Correlati

- [Sicurezza degli AI Agent](/it/docs/ai-agents-safety)
- [Template AGENTS.md](/it/docs/agents-md-template)
- [Configurazione del server MCP](/it/docs/ai-agents-mcp)
