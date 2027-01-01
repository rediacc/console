---
title: Referința ieșirii JSON
description: Referință pentru plicul de ieșire JSON al rdc, câmpurile de eroare, indiciile pentru pasul următor și ieșirea simulării.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: ro
sourceHash: "baed6a002b65c46c"
---

Orice comandă `rdc` își poate afișa rezultatul ca un singur plic JSON, astfel încât un script sau un agent AI să prelucreze o structură fixă în loc de text. Ieșirea trece singură la JSON când `rdc` rulează fără terminal (redirecționat printr-un pipe, într-un subshell sau lansat de un agent). Adăugați `--output json` (sau `-o json`) pentru a forța formatul JSON.

## Plicul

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

| Câmp | Tip | Descriere |
|-------|------|-------------|
| `success` | boolean | Dacă s-a încheiat comanda |
| `command` | string | Calea completă a comenzii, de exemplu `repo up` |
| `data` | obiect, tablou sau null | Conținutul la succes, `null` la eroare |
| `errors` | tablou sau null | Obiecte de eroare la eșec, `null` la succes |
| `warnings` | string[] | Avertismente care nu opresc execuția |
| `metrics` | obiect | Metadate despre execuție, de exemplu `duration_ms` |

Pentru a reduce consumul de tokenuri, limitați conținutul la cheile alese cu `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Erori

O comandă eșuată returnează `success: false`, `data: null` și unul sau mai multe obiecte de eroare.

| Câmp | Tip | Descriere |
|-------|------|-------------|
| `code` | string | Cod stabil, lizibil de către programe, de exemplu `NOT_FOUND` |
| `message` | string | Descriere pentru oameni |
| `retryable` | boolean | Dacă aceeași comandă poate reuși la o nouă încercare |
| `guidance` | string | Indiciu în text liber (vechi; preferați `next`) |
| `next` | obiect | Indiciu structurat pentru pasul următor, prezent numai la erorile cu o recuperare definită |

Numai `NETWORK_ERROR`, `RATE_LIMITED` și `API_ERROR` permit o nouă încercare, la fel și `REDIACC_RATE_LIMITED` al serverului MCP găzduit, după numărul de secunde indicat în mesaj. Erorile de autentificare, de resursă negăsită și de argument nevalid trebuie mai întâi remediate.

### Coduri din apelurile de instrumente MCP

Rezultatul unui instrument MCP poartă același cod de eroare în `structuredContent.code`. Pe lângă codurile din contractul CLI, nivelul MCP are cinci coduri proprii, iar serverul găzduit adaugă `REDIACC_RATE_LIMITED`.

| Cod | Semnificație |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Autorizația a expirat. Rezultatul conține un `reauthUrl` pentru una nouă. |
| `REDIACC_GRANT_REVOKED` | Autorizația a fost revocată în cont. |
| `REDIACC_KEY_ROTATED` | Cheia configurației a fost rotită după acordarea autorizației, deci autorizația trebuie acordată din nou. |
| `POLICY_DENIED` | Instrumentul nu este permis de activarea explicită sau de plafonul politicii organizației. |
| `NEEDS_CONFIRMATION` | Apelul are nevoie de confirmarea utilizatorului înainte de a rula. |
| `REDIACC_RATE_LIMITED` | Mai mult de 60 de apeluri într-un minut sau mai mult de 5 în același timp pentru o singură autorizație. Mesajul indică numărul de secunde de așteptat. |

Un executant care rulează o comandă ce modifică configurația poate răspunde și cu `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` sau `AUDIT_UNAVAILABLE`, iar o sesiune pierdută de executant răspunde cu `EXECUTOR_SESSION_UNKNOWN`. Consultați [Proxy și executant](/ro/docs/proxy-and-executor).

### Indicii structurate pentru pasul următor

La erori precum `PRECONDITION_MISMATCH`, `next` enumeră comenzile exacte de oferit utilizatorului. Un agent transmite `next.options[].run` întocmai și nu inventează niciodată o comandă proprie.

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

`next.summary` este decizia într-un singur rând, `next.options[]` conține alternativele, iar fiecare opțiune are o `description` și o comandă `run`.

### Indiciul de eșec și feedbackul

După o comandă eșuată (orice cod de ieșire diferit de zero, în afară de o eroare de utilizare), `rdc` afișează `Unexpected? rdc feedback report --last` pe stderr. În ieșirea JSON, aceeași trimitere se adaugă în `next.options[]`. Indiciul lipsește la erorile de utilizare și la comenzile `rdc feedback` eșuate. Setarea `REDIACC_FEEDBACK_HINT=0` îl dezactivează.

`rdc feedback report` afișează exact ce s-ar trimite. Nu se trimite nimic până când nu transmiteți `--yes` sau nu confirmă o persoană.

## Simulare

Aceste comenzi acceptă `--dry-run` și raportează ce s-ar întâmpla, cu `"dryRun": true` în `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` și `repo sync download`. Celelalte comenzi care îl acceptă sunt enumerate în `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Prelucrarea plicului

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

## Pagini conexe

- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
- [Șablon AGENTS.md](/ro/docs/agents-md-template)
- [Configurarea serverului MCP](/ro/docs/ai-agents-mcp)
- [MCP la distanță](/ro/docs/ai-agents-mcp-remote)
