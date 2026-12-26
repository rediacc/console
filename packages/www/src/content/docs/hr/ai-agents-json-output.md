---
title: "Referenca za JSON izlaz"
description: "Referenca za JSON omotnicu izlaza naredbe rdc, polja pogrešaka, savjete o sljedećem koraku i izlaz probnog pokretanja."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: hr
sourceHash: "baed6a002b65c46c"
---

Svaka `rdc` naredba može ispisati rezultat kao jednu JSON omotnicu, tako da skripta ili AI agent obrađuju nepromjenjivu strukturu umjesto teksta. Izlaz sam prelazi na JSON kada se `rdc` izvodi bez terminala (kroz cijev, u podljusci ili kada ga pokrene agent). Dodajte `--output json` (ili `-o json`) kako biste ga prisilno uključili.

## Omotnica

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
| `success` | boolean | Je li naredba dovršena |
| `command` | string | Puna putanja naredbe, primjerice `repo up` |
| `data` | objekt, niz ili null | Sadržaj kod uspjeha, `null` kod pogreške |
| `errors` | niz ili null | Objekti pogrešaka kod neuspjeha, `null` kod uspjeha |
| `warnings` | string[] | Upozorenja koja ne prekidaju rad |
| `metrics` | objekt | Metapodaci o izvršavanju, primjerice `duration_ms` |

Kako biste smanjili potrošnju tokena, ograničite sadržaj na odabrane ključeve s `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Pogreške

Neuspjela naredba vraća `success: false`, `data: null` i jedan ili više objekata pogrešaka.

| Polje | Vrsta | Opis |
|-------|------|-------------|
| `code` | string | Stabilni strojno čitljivi kod, primjerice `NOT_FOUND` |
| `message` | string | Opis razumljiv ljudima |
| `retryable` | boolean | Može li ista naredba uspjeti pri ponovnom pokušaju |
| `guidance` | string | Savjet u slobodnom tekstu (zastarjelo; prednost ima `next`) |
| `next` | objekt | Strukturirani savjet o sljedećem koraku, prisutan samo kod pogrešaka s određenim načinom oporavka |

Ponoviti se mogu samo `NETWORK_ERROR`, `RATE_LIMITED` i `API_ERROR`, a isto vrijedi i za `REDIACC_RATE_LIMITED` hostiranog MCP poslužitelja nakon broja sekundi koji navodi njegova poruka. Pogreške autentifikacije, pogreške „nije pronađeno” i pogreške neispravnog argumenta najprije treba ispraviti.

### Kodovi iz poziva MCP alata

Rezultat MCP alata nosi isti kod pogreške u `structuredContent.code`. Osim kodova iz CLI ugovora, MCP sloj javlja pet vlastitih, a hostirani poslužitelj dodaje `REDIACC_RATE_LIMITED`.

| Kod | Značenje |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Ovlaštenje je isteklo. Rezultat sadrži `reauthUrl` za novo. |
| `REDIACC_GRANT_REVOKED` | Ovlaštenje je opozvano u korisničkom računu. |
| `REDIACC_KEY_ROTATED` | Ključ konfiguracije promijenjen je otkako je ovlaštenje izdano, pa ga treba ponovno autorizirati. |
| `POLICY_DENIED` | Izričiti pristanak ili gornja granica pravila organizacije ne dopuštaju alat. |
| `NEEDS_CONFIRMATION` | Prije izvršavanja poziva potrebna je potvrda korisnika. |
| `REDIACC_RATE_LIMITED` | Više od 60 poziva u minuti ili više od 5 istodobnih za jedno ovlaštenje. Poruka navodi koliko sekundi treba čekati. |

Izvršitelj koji pokreće naredbu koja mijenja konfiguraciju može odgovoriti i s `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` ili `AUDIT_UNAVAILABLE`, a za sesiju koju je izvršitelj izgubio odgovara `EXECUTOR_SESSION_UNKNOWN`. Pogledajte [Proxy i izvršitelj](/hr/docs/proxy-and-executor).

### Strukturirani savjeti o sljedećem koraku

Kod pogrešaka kao što je `PRECONDITION_MISMATCH`, `next` navodi točne naredbe koje treba ponuditi korisniku. Agent prenosi `next.options[].run` doslovno i nikada ne izmišlja vlastitu naredbu.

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

`next.summary` je odluka u jednom retku, `next.options[]` sadrži moguće opcije, a svaka opcija ima `description` i naredbu `run`.

### Savjet nakon neuspjeha i povratne informacije

Nakon neuspjele naredbe (bilo koji izlazni kod različit od nule, osim pogreške u upotrebi), `rdc` na stderr ispisuje `Unexpected? rdc feedback report --last`. U JSON izlazu isti se uputnik dodaje u `next.options[]`. Savjet se ne prikazuje kod pogrešaka u upotrebi ni kod neuspjelih naredbi `rdc feedback`. Postavljanje `REDIACC_FEEDBACK_HINT=0` isključuje ga.

`rdc feedback report` ispisuje točno ono što bi bilo poslano. Ništa se ne šalje dok se ne proslijedi `--yes` ili dok osoba ne potvrdi.

## Probno pokretanje

Sljedeće naredbe prihvaćaju `--dry-run` i izvještavaju što bi se dogodilo, uz `"dryRun": true` u `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` i `repo sync download`. Ostale naredbe koje ga prihvaćaju navedene su u `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Obrada omotnice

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

## Povezano

- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
- [Predložak AGENTS.md](/hr/docs/agents-md-template)
- [Postavljanje MCP poslužitelja](/hr/docs/ai-agents-mcp)
- [Udaljeni MCP poslužitelj](/hr/docs/ai-agents-mcp-remote)
