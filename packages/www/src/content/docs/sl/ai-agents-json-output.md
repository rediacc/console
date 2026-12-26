---
title: Referenca izhoda JSON
description: Referenca za ovojnico izhoda JSON ukaza rdc, polja napak, namige za naslednje dejanje in izhod poskusnega zagona.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: sl
sourceHash: "baed6a002b65c46c"
---

Vsak ukaz `rdc` lahko rezultat izpiše kot eno ovojnico JSON, tako da skript ali agent UI razčlenjuje stalno obliko in ne besedila. Izhod se sam preklopi na JSON, kadar `rdc` teče brez terminala (preusmeritev v cev, podlupina ali zagon iz agenta). Z `--output json` (ali `-o json`) ga vsilite.

## Ovojnica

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

| Polje | Vrsta | Opis |
|-------|------|-------------|
| `success` | boolean | Ali se je ukaz uspešno končal |
| `command` | string | Celotna pot ukaza, na primer `repo up` |
| `data` | object, array ali null | Vsebina ob uspehu, `null` ob napaki |
| `errors` | array ali null | Objekti napak ob neuspehu, `null` ob uspehu |
| `warnings` | string[] | Opozorila, ki niso usodna |
| `metrics` | object | Metapodatki o izvajanju, na primer `duration_ms` |

Če želite porabiti manj žetonov, z `--fields` omejite vsebino na izbrane ključe:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Napake

Neuspel ukaz vrne `success: false`, `data: null` in enega ali več objektov napak.

| Polje | Vrsta | Opis |
|-------|------|-------------|
| `code` | string | Stalna strojno berljiva koda, na primer `NOT_FOUND` |
| `message` | string | Opis, razumljiv človeku |
| `retryable` | boolean | Ali lahko isti ukaz ob ponovnem poskusu uspe |
| `guidance` | string | Namig v prostem besedilu (zastarelo; raje uporabite `next`) |
| `next` | object | Strukturiran namig za naslednje dejanje, prisoten samo pri napakah z določenim postopkom za odpravo |

Ponovni poskus je smiseln samo pri `NETWORK_ERROR`, `RATE_LIMITED` in `API_ERROR`, pa tudi pri `REDIACC_RATE_LIMITED` gostovanega strežnika MCP po toliko sekundah, kot jih navaja njegovo sporočilo. Napake preverjanja pristnosti, neobstoječega vira in neveljavnih argumentov morate najprej odpraviti.

### Kode iz klicev orodij MCP

Rezultat orodja MCP nosi isto kodo napake v `structuredContent.code`. Poleg kod iz določil CLI sloj MCP vrača pet lastnih, gostovani strežnik pa doda še `REDIACC_RATE_LIMITED`.

| Koda | Pomen |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Dovoljenje je poteklo. Rezultat vsebuje `reauthUrl` za novo. |
| `REDIACC_GRANT_REVOKED` | Dovoljenje je bilo preklicano v uporabniškem računu. |
| `REDIACC_KEY_ROTATED` | Ključ konfiguracije je bil po izdaji dovoljenja zamenjan, zato je treba dovoljenje znova odobriti. |
| `POLICY_DENIED` | Izrecni vklop (opt-in) ali zgornja meja v pravilniku organizacije tega orodja ne dovoljuje. |
| `NEEDS_CONFIRMATION` | Klic potrebuje potrditev uporabnika, preden se izvede. |
| `REDIACC_RATE_LIMITED` | Več kot 60 klicev v minuti ali več kot 5 hkrati za eno dovoljenje. Sporočilo navede, koliko sekund je treba počakati. |

Izvajalnik lahko pri ukazu, ki spreminja konfiguracijo, vrne tudi `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` ali `AUDIT_UNAVAILABLE`, seja, ki jo je izvajalnik izgubil, pa vrne `EXECUTOR_SESSION_UNKNOWN`. Glejte [Proxy in izvajalnik](/sl/docs/proxy-and-executor).

### Strukturirani namigi za naslednje dejanje

Pri napakah, kot je `PRECONDITION_MISMATCH`, `next` navede točne ukaze, ki jih je treba ponuditi uporabniku. Agent `next.options[].run` posreduje dobesedno in si nikoli ne izmisli lastnega ukaza.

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

`next.summary` je odločitev v eni vrstici, `next.options[]` vsebuje možnosti, vsaka možnost pa ima `description` in ukaz `run`.

### Namig ob napaki in povratne informacije

Po neuspelem ukazu (vsak neničelni izhod, razen napake pri uporabi) `rdc` na stderr izpiše `Unexpected? rdc feedback report --last`. V izhodu JSON se isti kazalec doda v `next.options[]`. Namiga ni pri napakah pri uporabi in pri neuspelih ukazih `rdc feedback`. Izklopite ga z nastavitvijo `REDIACC_FEEDBACK_HINT=0`.

`rdc feedback report` izpiše natanko to, kar bi bilo poslano. Nič se ne pošlje, dokler ne podate `--yes` ali tega ne potrdi človek.

## Poskusni zagon

Ti ukazi sprejmejo `--dry-run` in poročajo, kaj bi se zgodilo, z `"dryRun": true` v `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` in `repo sync download`. Drugi ukazi, ki ga sprejmejo, so navedeni v `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Razčlenjevanje ovojnice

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

## Povezane strani

- [Varnost agentov UI](/sl/docs/ai-agents-safety)
- [Predloga AGENTS.md](/sl/docs/agents-md-template)
- [Nastavitev strežnika MCP](/sl/docs/ai-agents-mcp)
- [Oddaljeni strežnik MCP](/sl/docs/ai-agents-mcp-remote)
