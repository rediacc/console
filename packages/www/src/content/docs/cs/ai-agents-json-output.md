---
title: Referenční popis výstupu JSON
description: Popis obálky výstupu JSON příkazu rdc, chybových polí, nápovědy k dalším krokům a výstupu zkušebního běhu.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: cs
sourceHash: "baed6a002b65c46c"
---

Každý příkaz `rdc` umí vypsat výsledek jako jednu obálku JSON, takže skript nebo AI agent zpracovává pevnou strukturu místo textu. Výstup se přepne na JSON sám, když `rdc` běží bez terminálu (přes rouru, v subshellu nebo spuštěný agentem). Vynutíte ho přepínačem `--output json` (nebo `-o json`).

## Obálka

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

| Pole | Typ | Popis |
|-------|------|-------------|
| `success` | boolean | Zda se příkaz dokončil |
| `command` | string | Celá cesta příkazu, například `repo up` |
| `data` | objekt, pole nebo null | Data při úspěchu, `null` při chybě |
| `errors` | pole nebo null | Objekty chyb při selhání, `null` při úspěchu |
| `warnings` | string[] | Varování, která nejsou fatální |
| `metrics` | objekt | Metadata o spuštění, například `duration_ms` |

Chcete-li ušetřit tokeny, omezte data na vybrané klíče pomocí `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Chyby

Neúspěšný příkaz vrací `success: false`, `data: null` a jeden nebo více objektů chyb.

| Pole | Typ | Popis |
|-------|------|-------------|
| `code` | string | Stálý strojově čitelný kód, například `NOT_FOUND` |
| `message` | string | Popis čitelný pro člověka |
| `retryable` | boolean | Zda stejný příkaz může při opakování uspět |
| `guidance` | string | Volný text s nápovědou (starší; dávejte přednost `next`) |
| `next` | objekt | Strukturovaná nápověda k dalšímu kroku, jen u chyb s definovanou nápravou |

Opakovat lze jen `NETWORK_ERROR`, `RATE_LIMITED` a `API_ERROR`, a také `REDIACC_RATE_LIMITED` hostovaného serveru MCP po uplynutí počtu sekund uvedeného v jeho zprávě. U chyb ověření, nenalezených objektů a neplatných argumentů je nejprve nutné odstranit příčinu.

### Kódy z volání nástrojů MCP

Výsledek nástroje MCP nese stejný kód chyby v `structuredContent.code`. Kromě kódů definovaných pro CLI přidává vrstva MCP pět vlastních a hostovaný server ještě `REDIACC_RATE_LIMITED`.

| Kód | Význam |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Platnost oprávnění vypršela. Výsledek obsahuje `reauthUrl` pro nové. |
| `REDIACC_GRANT_REVOKED` | Oprávnění bylo v účtu odvoláno. |
| `REDIACC_KEY_ROTATED` | Klíč konfigurace se od udělení oprávnění obměnil, takže je nutné oprávnění znovu schválit. |
| `POLICY_DENIED` | Použití nástroje nedovoluje udělené povolení nebo nejvyšší mez daná pravidly organizace. |
| `NEEDS_CONFIRMATION` | Volání před spuštěním vyžaduje potvrzení uživatele. |
| `REDIACC_RATE_LIMITED` | Více než 60 volání za minutu nebo více než 5 současně na jedno oprávnění. Zpráva uvádí, kolik sekund počkat. |

Vykonavatel, který spouští příkaz měnící konfiguraci, může odpovědět také `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` nebo `AUDIT_UNAVAILABLE` a na relaci, kterou vykonavatel ztratil, odpovídá `EXECUTOR_SESSION_UNKNOWN`. Viz [Proxy a vykonavatel](/cs/docs/proxy-and-executor).

### Strukturovaná nápověda k dalšímu kroku

U chyb, jako je `PRECONDITION_MISMATCH`, uvádí `next` přesné příkazy, které lze uživateli nabídnout. Agent předává `next.options[].run` doslova a nikdy si nevymýšlí vlastní příkaz.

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

`next.summary` je rozhodnutí na jeden řádek, `next.options[]` obsahuje alternativy a každá možnost má `description` a příkaz `run`.

### Nápověda po selhání a zpětná vazba

Po neúspěšném příkazu (jakýkoli nenulový návratový kód kromě chyby v použití) vypíše `rdc` na stderr `Unexpected? rdc feedback report --last`. Ve výstupu JSON se stejný odkaz přidá do `next.options[]`. U chyb v použití a u neúspěšných příkazů `rdc feedback` se nápověda nezobrazuje. Vypnete ji nastavením `REDIACC_FEEDBACK_HINT=0`.

`rdc feedback report` vypíše přesně to, co by se odeslalo. Nic se neodešle, dokud nepředáte `--yes` nebo to nepotvrdí člověk.

## Zkušební běh

Následující příkazy přijímají `--dry-run`. Ohlásí, co by se stalo, a v `data` uvedou `"dryRun": true`: `repo up`, `repo down`, `repo delete`, `repo sync upload` a `repo sync download`. Další příkazy, které ho přijímají, jsou uvedené v `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Zpracování obálky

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

## Související

- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
- [Šablona AGENTS.md](/cs/docs/agents-md-template)
- [Nastavení serveru MCP](/cs/docs/ai-agents-mcp)
- [Vzdálený server MCP](/cs/docs/ai-agents-mcp-remote)
