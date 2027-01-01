---
title: "JSON-tulosteen viite"
description: "Viite: rdc:n JSON-kuori, virhekentät, vihjeet seuraavasta toimesta ja dry-run-tuloste."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: fi
sourceHash: "baed6a002b65c46c"
---

Jokainen `rdc`-komento voi tulostaa tuloksensa yhtenä JSON-kuorena, joten skripti tai tekoälyagentti jäsentää tekstin sijaan kiinteän rakenteen. Tuloste vaihtuu JSON-muotoon itsestään, kun `rdc` ajetaan ilman päätettä (putkitettuna, alikuoressa tai agentin käynnistämänä). Voit pakottaa sen valitsimella `--output json` (tai `-o json`).

## Kuori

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

| Kenttä | Tyyppi | Kuvaus |
|-------|------|-------------|
| `success` | boolean | Valmistuiko komento |
| `command` | string | Komennon koko polku, kuten `repo up` |
| `data` | object, array tai null | Hyötytiedot onnistuessa, virheessä `null` |
| `errors` | array tai null | Virheobjektit epäonnistuessa, onnistuessa `null` |
| `warnings` | string[] | Varoitukset, jotka eivät keskeytä |
| `metrics` | object | Suorituksen metatiedot, kuten `duration_ms` |

Vähennä tokenien kulutusta rajaamalla hyötytiedot valittuihin avaimiin valitsimella `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Virheet

Epäonnistunut komento palauttaa `success: false`, `data: null` ja yhden tai useamman virheobjektin.

| Kenttä | Tyyppi | Kuvaus |
|-------|------|-------------|
| `code` | string | Pysyvä koneluettava koodi, kuten `NOT_FOUND` |
| `message` | string | Ihmisen luettava kuvaus |
| `retryable` | boolean | Voiko sama komento onnistua uudella yrityksellä |
| `guidance` | string | Vapaamuotoinen vihje (vanhentunut; käytä mieluummin `next`-kenttää) |
| `next` | object | Rakenteinen vihje seuraavasta toimesta, mukana vain virheissä, joille on määritelty toipumiskeino |

Vain `NETWORK_ERROR`, `RATE_LIMITED` ja `API_ERROR` kannattaa yrittää uudelleen, samoin Rediaccin ylläpitämän MCP-palvelimen `REDIACC_RATE_LIMITED` sen sekuntimäärän jälkeen, jonka viesti ilmoittaa. Jos todennus epäonnistuu, kohdetta ei löydy tai argumentti on virheellinen, syy on korjattava ensin.

### MCP-työkalukutsujen koodit

MCP-työkalun tulos sisältää saman virhekoodin kentässä `structuredContent.code`. CLI:n komentoluettelon koodien lisäksi MCP-kerros antaa viisi omaa koodia, ja Rediaccin ylläpitämä palvelin lisää koodin `REDIACC_RATE_LIMITED`.

| Koodi | Merkitys |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Valtuutuksen voimassaolo on päättynyt. Tuloksessa on `reauthUrl` uutta valtuutusta varten. |
| `REDIACC_GRANT_REVOKED` | Valtuutus on mitätöity tilillä. |
| `REDIACC_KEY_ROTATED` | Konfiguraatioavain on vaihdettu valtuutuksen antamisen jälkeen, joten valtuutus on uusittava. |
| `POLICY_DENIED` | Erillinen sallinta puuttuu tai organisaation käytännön yläraja ei salli työkalua. |
| `NEEDS_CONFIRMATION` | Kutsu tarvitsee käyttäjän vahvistuksen ennen ajoa. |
| `REDIACC_RATE_LIMITED` | Yli 60 kutsua minuutissa tai yli 5 kutsua yhtä aikaa yhdellä valtuutuksella. Viesti kertoo, montako sekuntia pitää odottaa. |

Konfiguraatiota muuttavaa komentoa ajava suorittaja voi vastata myös `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` tai `AUDIT_UNAVAILABLE`, ja jos suorittaja on kadottanut istunnon, vastaus on `EXECUTOR_SESSION_UNKNOWN`. Katso [Välityspalvelin ja suorittaja](/fi/docs/proxy-and-executor).

### Rakenteiset vihjeet seuraavasta toimesta

Virheissä kuten `PRECONDITION_MISMATCH` kenttä `next` luettelee täsmälliset komennot, joita käyttäjälle tarjotaan. Agentti välittää `next.options[].run`-arvon sanasta sanaan eikä koskaan keksi omaa komentoa.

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

`next.summary` on yhden rivin päätös, `next.options[]` sisältää vaihtoehdot, ja jokaisessa vaihtoehdossa on `description` ja `run`-komento.

### Virhevihje ja palaute

Epäonnistuneen komennon jälkeen (mikä tahansa nollasta poikkeava paluukoodi paitsi käyttövirhe) `rdc` tulostaa vakiovirhevirtaan `Unexpected? rdc feedback report --last`. JSON-tulosteessa sama viittaus lisätään kohtaan `next.options[]`. Vihjettä ei näytetä käyttövirheissä eikä epäonnistuneissa `rdc feedback` -komennoissa. Asetus `REDIACC_FEEDBACK_HINT=0` poistaa sen käytöstä.

`rdc feedback report` tulostaa täsmälleen sen, mitä lähetettäisiin. Mitään ei lähetetä ennen kuin annetaan `--yes` tai ihminen vahvistaa.

## Koeajo (dry run)

Seuraavat komennot hyväksyvät valitsimen `--dry-run` ja kertovat, mitä tapahtuisi, kentän `data` arvolla `"dryRun": true`: `repo up`, `repo down`, `repo delete`, `repo sync upload` ja `repo sync download`. Muut valitsimen hyväksyvät komennot näkyvät ohjeessa `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Jäsennä kuori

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

## Aiheeseen liittyvää

- [Tekoälyagenttien turvallisuus](/fi/docs/ai-agents-safety)
- [AGENTS.md-malli](/fi/docs/agents-md-template)
- [MCP-palvelimen käyttöönotto](/fi/docs/ai-agents-mcp)
- [MCP-etäpalvelin](/fi/docs/ai-agents-mcp-remote)
