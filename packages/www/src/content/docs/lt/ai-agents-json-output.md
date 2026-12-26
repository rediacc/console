---
title: JSON išvesties žinynas
description: rdc JSON išvesties struktūros, klaidų laukų, kito veiksmo užuominų ir bandomojo paleidimo išvesties žinynas.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: lt
sourceHash: "baed6a002b65c46c"
---

Kiekviena `rdc` komanda gali išvesti rezultatą kaip vieną JSON struktūrą (envelope), todėl scenarijus ar DI agentas apdoroja pastovų formatą, o ne tekstą. Kai `rdc` veikia be terminalo (per konvejerį, vidiniame apvalkale arba paleista agento), išvestis į JSON persijungia savaime. Norėdami tai priverstinai įjungti, pridėkite `--output json` (arba `-o json`).

## Struktūra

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

| Laukas | Tipas | Aprašymas |
|-------|------|-------------|
| `success` | boolean | Ar komanda įvykdyta |
| `command` | string | Visas komandos kelias, pavyzdžiui, `repo up` |
| `data` | object, array arba null | Duomenys sėkmės atveju, klaidos atveju `null` |
| `errors` | array arba null | Klaidų objektai nesėkmės atveju, sėkmės atveju `null` |
| `warnings` | string[] | Įspėjimai, dėl kurių vykdymas nenutrūksta |
| `metrics` | object | Vykdymo metaduomenys, pavyzdžiui, `duration_ms` |

Kad sunaudotumėte mažiau žetonų (tokens), parinktimi `--fields` palikite tik pasirinktus raktus:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Klaidos

Nepavykusi komanda grąžina `success: false`, `data: null` ir vieną ar kelis klaidų objektus.

| Laukas | Tipas | Aprašymas |
|-------|------|-------------|
| `code` | string | Pastovus programiškai skaitomas kodas, pavyzdžiui, `NOT_FOUND` |
| `message` | string | Žmogui suprantamas aprašymas |
| `retryable` | boolean | Ar pakartojus tą pačią komandą ji gali pavykti |
| `guidance` | string | Laisvos formos patarimas (senas; verčiau naudokite `next`) |
| `next` | object | Struktūrizuota kito veiksmo užuomina, tik klaidoms, kurioms numatytas atkūrimo būdas |

Pakartoti galima tik esant `NETWORK_ERROR`, `RATE_LIMITED` ir `API_ERROR`, taip pat nuotolinio MCP serverio `REDIACC_RATE_LIMITED`, praėjus jo pranešime nurodytam sekundžių skaičiui. Autentifikavimo, nerasto objekto ir neteisingo argumento klaidas pirmiausia reikia ištaisyti.

### MCP įrankių iškvietimų kodai

MCP įrankio rezultate tas pats klaidos kodas pateikiamas lauke `structuredContent.code`. Be CLI sutarties kodų, MCP sluoksnis turi dar penkis savo, o nuotolinis serveris prideda `REDIACC_RATE_LIMITED`.

| Kodas | Reikšmė |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Leidimo galiojimas baigėsi. Rezultate yra `reauthUrl` naujam leidimui gauti. |
| `REDIACC_GRANT_REVOKED` | Leidimas paskyroje atšauktas. |
| `REDIACC_KEY_ROTATED` | Nuo leidimo suteikimo pakeistas konfigūracijos raktas, todėl leidimą reikia suteikti iš naujo. |
| `POLICY_DENIED` | Pasirinktinis sutikimas arba organizacijos politikos riba neleidžia naudoti įrankio. |
| `NEEDS_CONFIRMATION` | Prieš vykdant iškvietimą reikia naudotojo patvirtinimo. |
| `REDIACC_RATE_LIMITED` | Vienam leidimui tenka daugiau nei 60 iškvietimų per minutę arba daugiau nei 5 vienu metu. Pranešime nurodyta, kiek sekundžių laukti. |

Konfigūraciją keičiančią komandą vykdantis vykdytojas taip pat gali atsakyti `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` arba `AUDIT_UNAVAILABLE`, o kai vykdytojas praranda seansą, atsakoma `EXECUTOR_SESSION_UNKNOWN`. Žr. [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor).

### Struktūrizuotos kito veiksmo užuominos

Esant tokioms klaidoms kaip `PRECONDITION_MISMATCH`, lauke `next` išvardytos tikslios komandos, kurias reikia pasiūlyti naudotojui. Agentas perduoda `next.options[].run` pažodžiui ir niekada neišgalvoja savo komandos.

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

`next.summary` yra sprendimas viena eilute, `next.options[]` pateikia alternatyvas, o kiekviena parinktis turi `description` ir `run` komandą.

### Užuomina po nesėkmės ir atsiliepimai

Po nepavykusios komandos (bet koks ne nulinis išėjimo kodas, išskyrus naudojimo klaidą) `rdc` į stderr išveda `Unexpected? rdc feedback report --last`. JSON išvestyje ta pati nuoroda pridedama prie `next.options[]`. Šios užuominos nėra naudojimo klaidų atveju ir nepavykus `rdc feedback` komandoms. Ją išjungia `REDIACC_FEEDBACK_HINT=0`.

`rdc feedback report` tiksliai parodo, kas būtų išsiųsta. Niekas nesiunčiama, kol neperduodama `--yes` arba to nepatvirtina žmogus.

## Bandomasis paleidimas

Šios komandos priima `--dry-run` ir praneša, kas įvyktų, o `data` lauke pateikia `"dryRun": true`: `repo up`, `repo down`, `repo delete`, `repo sync upload` ir `repo sync download`. Kitos šią parinktį priimančios komandos išvardytos `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Struktūros apdorojimas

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

## Susiję puslapiai

- [DI agentų saugumas](/lt/docs/ai-agents-safety)
- [AGENTS.md šablonas](/lt/docs/agents-md-template)
- [MCP serverio sąranka](/lt/docs/ai-agents-mcp)
- [Nuotolinis MCP](/lt/docs/ai-agents-mcp-remote)
