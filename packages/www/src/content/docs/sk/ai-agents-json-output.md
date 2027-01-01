---
title: Referencia výstupu JSON
description: Referencia obálky JSON výstupu rdc, polí chýb, rád k ďalšiemu kroku a výstupu skúšobného behu.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: sk
sourceHash: "baed6a002b65c46c"
---

Každý príkaz `rdc` dokáže vypísať výsledok ako jednu obálku JSON, takže skript alebo AI agent spracúva pevnú štruktúru namiesto textu. Keď `rdc` beží bez terminálu (s presmerovaným výstupom, v subshelli alebo spustený agentom), na JSON prepne sám. Vynútite ho pridaním `--output json` (alebo `-o json`).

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
| `success` | boolean | Či sa príkaz dokončil |
| `command` | string | Celá cesta príkazu, napríklad `repo up` |
| `data` | object, array alebo null | Údaje pri úspechu, `null` pri chybe |
| `errors` | array alebo null | Objekty chýb pri zlyhaní, `null` pri úspechu |
| `warnings` | string[] | Upozornenia, ktoré príkaz nezastavia |
| `metrics` | object | Údaje o vykonaní, napríklad `duration_ms` |

Ak chcete ušetriť tokeny, obmedzte údaje na vybrané kľúče pomocou `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Chyby

Neúspešný príkaz vráti `success: false`, `data: null` a jeden alebo viac objektov chýb.

| Pole | Typ | Popis |
|-------|------|-------------|
| `code` | string | Stabilný strojovo čitateľný kód, napríklad `NOT_FOUND` |
| `message` | string | Popis zrozumiteľný pre človeka |
| `retryable` | boolean | Či môže ten istý príkaz pri opakovaní uspieť |
| `guidance` | string | Voľná textová rada (staršie pole; uprednostnite `next`) |
| `next` | object | Štruktúrovaná rada k ďalšiemu kroku, iba pri chybách s určeným postupom nápravy |

Opakovať sa dajú len `NETWORK_ERROR`, `RATE_LIMITED` a `API_ERROR`, a tiež `REDIACC_RATE_LIMITED` hosťovaného servera MCP po uplynutí počtu sekúnd uvedeného v jeho správe. Chyby overenia, nenájdeného objektu a neplatného argumentu treba najprv opraviť.

### Kódy z volaní nástrojov MCP

Výsledok nástroja MCP nesie rovnaký kód chyby v `structuredContent.code`. Okrem kódov, ktoré definuje CLI, má vrstva MCP päť vlastných a hosťovaný server pridáva `REDIACC_RATE_LIMITED`.

| Kód | Význam |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Platnosť povolenia vypršala. Výsledok obsahuje `reauthUrl` na získanie nového. |
| `REDIACC_GRANT_REVOKED` | Povolenie bolo v účte odvolané. |
| `REDIACC_KEY_ROTATED` | Kľúč konfigurácie sa od udelenia povolenia zmenil, preto treba povolenie znova schváliť. |
| `POLICY_DENIED` | Používateľ tento nástroj výslovne nepovolil alebo ho nedovoľujú pravidlá organizácie. |
| `NEEDS_CONFIRMATION` | Volanie musí pred spustením potvrdiť používateľ. |
| `REDIACC_RATE_LIMITED` | Viac ako 60 volaní za minútu alebo viac ako 5 naraz na jedno povolenie. Správa uvádza, koľko sekúnd treba počkať. |

Vykonávač, ktorý spúšťa príkaz meniaci konfiguráciu, môže odpovedať aj `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` alebo `AUDIT_UNAVAILABLE` a pri relácii, ktorú vykonávač stratil, odpovie `EXECUTOR_SESSION_UNKNOWN`. Pozrite si [Proxy a vykonávač](/sk/docs/proxy-and-executor).

### Štruktúrované rady k ďalšiemu kroku

Pri chybách ako `PRECONDITION_MISMATCH` pole `next` uvádza presné príkazy, ktoré treba ponúknuť používateľovi. Agent odovzdá `next.options[].run` doslova a nikdy si nevymýšľa vlastný príkaz.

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

`next.summary` je rozhodnutie v jednom riadku, `next.options[]` obsahuje možnosti a každá z nich má `description` a príkaz `run`.

### Rada po zlyhaní a spätná väzba

Po neúspešnom príkaze (akýkoľvek nenulový návratový kód okrem chyby použitia) vypíše `rdc` na stderr `Unexpected? rdc feedback report --last`. Vo výstupe JSON sa ten istý odkaz pridá do `next.options[]`. Pri chybách použitia a pri neúspešných príkazoch `rdc feedback` sa rada nezobrazuje. Vypnete ju nastavením `REDIACC_FEEDBACK_HINT=0`.

`rdc feedback report` vypíše presne to, čo by sa odoslalo. Nič sa neodošle, kým nezadáte `--yes` alebo kým odoslanie nepotvrdí človek.

## Skúšobný beh

Tieto príkazy prijímajú `--dry-run` a s `"dryRun": true` v `data` oznámia, čo by sa stalo: `repo up`, `repo down`, `repo delete`, `repo sync upload` a `repo sync download`. Ďalšie príkazy, ktoré ho prijímajú, majú tento prepínač uvedený v `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Spracovanie obálky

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

## Súvisiace

- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
- [Šablóna AGENTS.md pre AI asistentov](/sk/docs/agents-md-template)
- [Nastavenie servera MCP](/sk/docs/ai-agents-mcp)
- [Vzdialený server MCP](/sk/docs/ai-agents-mcp-remote)
