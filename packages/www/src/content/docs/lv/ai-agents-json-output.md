---
title: JSON izvades uzziņa
description: Uzziņa par rdc JSON izvades apvalku, kļūdu laukiem, nākamās darbības norādēm un izmēģinājuma palaišanas izvadi.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: lv
sourceHash: "baed6a002b65c46c"
---

Katra `rdc` komanda var izvadīt rezultātu kā vienu JSON apvalku, tāpēc skripts vai MI aģents apstrādā nemainīgu struktūru, nevis tekstu. Izvade pati pārslēdzas uz JSON, kad `rdc` darbojas bez termināļa (konveijerā, apakščaulā vai aģenta palaists). Pievienojiet `--output json` (vai `-o json`), lai to ieslēgtu vienmēr.

## Apvalks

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

| Lauks | Tips | Apraksts |
|-------|------|-------------|
| `success` | boolean | Vai komanda pabeigta sekmīgi |
| `command` | string | Pilns komandas ceļš, piemēram, `repo up` |
| `data` | object, array vai null | Dati, ja izdevies, `null` kļūdas gadījumā |
| `errors` | array vai null | Kļūdu objekti neveiksmes gadījumā, `null`, ja izdevies |
| `warnings` | string[] | Brīdinājumi, kas neaptur darbību |
| `metrics` | object | Izpildes metadati, piemēram, `duration_ms` |

Lai patērētu mazāk tekstvienību, ar `--fields` atstājiet tikai izvēlētās atslēgas:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Kļūdas

Neizdevusies komanda atgriež `success: false`, `data: null` un vienu vai vairākus kļūdu objektus.

| Lauks | Tips | Apraksts |
|-------|------|-------------|
| `code` | string | Stabils, mašīnlasāms kods, piemēram, `NOT_FOUND` |
| `message` | string | Cilvēkam saprotams apraksts |
| `retryable` | boolean | Vai tā pati komanda atkārtojot var izdoties |
| `guidance` | string | Padoms brīvā tekstā (novecojis, lietojiet `next`) |
| `next` | object | Strukturēta nākamās darbības norāde, tikai kļūdām ar noteiktu atkopšanas ceļu |

Atkārtot var tikai `NETWORK_ERROR`, `RATE_LIMITED` un `API_ERROR`, kā arī mitinātā MCP servera `REDIACC_RATE_LIMITED` pēc ziņojumā norādītā sekunžu skaita. Autentifikācijas, „nav atrasts” un nederīga argumenta kļūdas vispirms jānovērš.

### Kodi no MCP rīku izsaukumiem

MCP rīka rezultātā tas pats kļūdas kods ir laukā `structuredContent.code`. Papildus CLI standarta kodiem MCP slānis izmanto piecus savus, bet mitinātais serveris pievieno `REDIACC_RATE_LIMITED`.

| Kods | Nozīme |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Piekļuves atļaujas termiņš ir beidzies. Rezultātā ir `reauthUrl`, ar ko iegūt jaunu. |
| `REDIACC_GRANT_REVOKED` | Piekļuves atļauja ir atsaukta kontā. |
| `REDIACC_KEY_ROTATED` | Konfigurācijas atslēga ir nomainīta pēc atļaujas izsniegšanas, tāpēc atļauja jāautorizē no jauna. |
| `POLICY_DENIED` | Lietotāja piekrišana vai organizācijas politikas augšējā robeža šo rīku neatļauj. |
| `NEEDS_CONFIRMATION` | Pirms izsaukuma izpildes vajadzīgs lietotāja apstiprinājums. |
| `REDIACC_RATE_LIMITED` | Vairāk nekā 60 izsaukumi minūtē vai vairāk nekā 5 vienlaikus vienai atļaujai. Ziņojumā ir nosaukts, cik sekunžu jāgaida. |

Izpildītājs, kas izpilda konfigurāciju mainošu komandu, var atbildēt arī ar `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` vai `AUDIT_UNAVAILABLE`, bet par sesiju, ko izpildītājs ir zaudējis, atbild ar `EXECUTOR_SESSION_UNKNOWN`. Skatiet [Starpniekserveris un izpildītājs](/lv/docs/proxy-and-executor).

### Strukturētas nākamās darbības norādes

Tādām kļūdām kā `PRECONDITION_MISMATCH` laukā `next` ir uzskaitītas precīzas komandas, kuras piedāvāt lietotājam. Aģents nodod `next.options[].run` burtiski un nekad neizdomā savu komandu.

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

`next.summary` ir lēmums vienā rindā, `next.options[]` satur alternatīvas, un katrai iespējai ir `description` un komanda `run`.

### Kļūmes norāde un atsauksmes

Pēc neizdevušās komandas (jebkurš izejas kods, kas nav nulle, izņemot lietošanas kļūdu) `rdc` izvada stderr rindu `Unexpected? rdc feedback report --last`. JSON izvadē tā pati norāde tiek pievienota `next.options[]`. Lietošanas kļūdu un neizdevušos `rdc feedback` komandu gadījumā norādes nav. Iestatījums `REDIACC_FEEDBACK_HINT=0` to izslēdz.

`rdc feedback report` precīzi parāda, kas tiktu nosūtīts. Nekas netiek sūtīts, kamēr nav norādīts `--yes` vai cilvēks to neapstiprina.

## Izmēģinājuma palaišana

Šīs komandas pieņem `--dry-run` un ziņo, kas notiktu, ar `"dryRun": true` laukā `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` un `repo sync download`. Pārējās komandas, kas to pieņem, ir redzamas `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Apvalka apstrāde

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

## Saistītās lapas

- [MI aģentu drošība](/lv/docs/ai-agents-safety)
- [AGENTS.md veidne](/lv/docs/agents-md-template)
- [MCP servera iestatīšana](/lv/docs/ai-agents-mcp)
- [Attālais MCP](/lv/docs/ai-agents-mcp-remote)
