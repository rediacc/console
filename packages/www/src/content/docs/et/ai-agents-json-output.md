---
title: JSON-väljundi viide
description: Viide rdc JSON-väljundi ümbrikule, veaväljadele, järgmise sammu vihjetele ja kuivkäivituse väljundile.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: et
sourceHash: "baed6a002b65c46c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Iga `rdc` käsk võib oma tulemuse printida ühe JSON-ümbrikuna, nii et skript või AI agent parsib fikseeritud kuju teksti asemel. Väljund lülitub ise JSON-ile, kui `rdc` töötab ilma terminalita (toru, alamkest või agendi käivitatud). Lisa `--output json` (või `-o json`), et seda sundida.

## Ümbrik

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

| Väli | Tüüp | Kirjeldus |
|-------|------|-------------|
| `success` | boolean | Kas käsk lõppes |
| `command` | string | Käsu täielik tee, näiteks `repo up` |
| `data` | object, array või null | Andmed õnnestumisel, `null` veal |
| `errors` | array või null | Veaobjektid tõrkel, `null` õnnestumisel |
| `warnings` | string[] | Mittekatastroofilised hoiatused |
| `metrics` | object | Täitmise metaandmed, näiteks `duration_ms` |

Tokenikasutuse vähendamiseks piira andmed valitud võtmetega lipuga `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Vead

Ebaõnnestunud käsk tagastab `success: false`, `data: null` ja ühe või mitu veaobjekti.

| Väli | Tüüp | Kirjeldus |
|-------|------|-------------|
| `code` | string | Stabiilne masinloetav kood, näiteks `NOT_FOUND` |
| `message` | string | Inimloetav kirjeldus |
| `retryable` | boolean | Kas sama käsk võib kordamisel õnnestuda |
| `guidance` | string | Vabatekstiline vihje (vana; eelista `next`) |
| `next` | object | Struktureeritud järgmise sammu vihje, olemas ainult vigade puhul, millel on määratud taaste |

Korduskatset lubavad ainult `NETWORK_ERROR`, `RATE_LIMITED` ja `API_ERROR`, ning samuti hostitud MCP-serveri `REDIACC_RATE_LIMITED` pärast teates nimetatud sekundeid. Autentimise, mitteleidmise ja vigase argumendi vead vajavad esmalt parandust.

### MCP tööriistakutsete koodid

MCP tööriista tulemus kannab sama veakoodi väljal `structuredContent.code`. Lisaks CLI lepingu koodidele annab MCP kiht viis oma koodi ning hostitud server lisab koodi `REDIACC_RATE_LIMITED`.

| Kood | Tähendus |
|------|----------|
| `REDIACC_GRANT_EXPIRED` | Loa kehtivus on lõppenud. Tulemus sisaldab uue loa saamiseks `reauthUrl`-i. |
| `REDIACC_GRANT_REVOKED` | Luba tühistati kontol. |
| `REDIACC_KEY_ROTATED` | Seadistuse võtit on pärast loa loomist vahetatud, seega tuleb luba uuesti autoriseerida. |
| `POLICY_DENIED` | Kasutaja nõusolek või organisatsiooni poliitika ülempiir ei luba seda tööriista. |
| `NEEDS_CONFIRMATION` | Kutse vajab enne täitmist kasutaja kinnitust. |
| `REDIACC_RATE_LIMITED` | Ühe loa kohta tehti üle 60 kutse minutis või on korraga käimas üle 5 kutse. Teade nimetab ooteaja sekundites. |

Seadistust muutvat käsku täitev käitaja võib vastata ka koodidega `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` või `AUDIT_UNAVAILABLE` ning käitaja kaotatud seansile vastatakse koodiga `EXECUTOR_SESSION_UNKNOWN`. Vaata [Proxy ja käitaja](/et/docs/proxy-and-executor).

### Struktureeritud järgmise sammu vihjed

Vigade, näiteks `PRECONDITION_MISMATCH`, puhul loetleb `next` täpsed käsud, mida kasutajale pakkuda. Agent edastab `next.options[].run` sõna-sõnalt ega mõtle kunagi ise käsku välja.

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

`next.summary` on ühe rea otsus, `next.options[]` hoiab alternatiive ja igal valikul on `description` ning käsk `run`.

### Tõrkevihje ja tagasiside

Pärast ebaõnnestunud käsku (mis tahes nullist erinev väljumine peale kasutusvea) prindib `rdc` stderr'i `Unexpected? rdc feedback report --last`. JSON-väljundis liitub sama viide `next.options[]`-ga. Vihjet pole kasutusvigade ja ebaõnnestuvate `rdc feedback` käskude puhul. `REDIACC_FEEDBACK_HINT=0` seadmine lülitab selle välja.

`rdc feedback report` prindib täpselt, mis saadetaks. Midagi ei saadeta enne, kui antakse `--yes` või inimene kinnitab.

## Kuivkäivitus

Need käsud aktsepteerivad `--dry-run` ja teatavad, mis juhtuks, väljaga `"dryRun": true` kohas `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` ja `repo sync download`. Muud käsud, mis seda aktsepteerivad, on loetletud käsus `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Ümbriku parsimine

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

## Seotud

- [AI agendi ohutus](/et/docs/ai-agents-safety)
- [AGENTS.md mall](/et/docs/agents-md-template)
- [MCP serveri seadistus](/et/docs/ai-agents-mcp)
- [Kaug-MCP server](/et/docs/ai-agents-mcp-remote)
