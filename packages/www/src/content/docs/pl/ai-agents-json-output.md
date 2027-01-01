---
title: Dokumentacja wyjścia JSON
description: Opis koperty JSON zwracanej przez rdc, pól błędów, wskazówek o następnych krokach i wyniku przebiegu próbnego.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: pl
sourceHash: "baed6a002b65c46c"
---

Każde polecenie `rdc` może wypisać wynik jako jedną kopertę JSON, dzięki czemu skrypt lub agent AI przetwarza stałą strukturę zamiast tekstu. Wyjście samo przełącza się na JSON, gdy `rdc` działa bez terminala (w potoku, w podpowłoce lub uruchomione przez agenta). Dodaj `--output json` (lub `-o json`), aby to wymusić.

## Koperta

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

| Pole | Typ | Opis |
|-------|------|-------------|
| `success` | boolean | Czy polecenie zostało wykonane |
| `command` | string | Pełna ścieżka polecenia, na przykład `repo up` |
| `data` | object, array lub null | Dane przy powodzeniu, `null` przy błędzie |
| `errors` | array lub null | Obiekty błędów przy niepowodzeniu, `null` przy powodzeniu |
| `warnings` | string[] | Ostrzeżenia, które nie przerywają działania |
| `metrics` | object | Metadane wykonania, takie jak `duration_ms` |

Aby zużywać mniej tokenów, ogranicz dane do wybranych kluczy za pomocą `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Błędy

Nieudane polecenie zwraca `success: false`, `data: null` i co najmniej jeden obiekt błędu.

| Pole | Typ | Opis |
|-------|------|-------------|
| `code` | string | Stały kod do odczytu maszynowego, na przykład `NOT_FOUND` |
| `message` | string | Opis czytelny dla człowieka |
| `retryable` | boolean | Czy to samo polecenie może się udać przy ponownej próbie |
| `guidance` | string | Wskazówka w postaci dowolnego tekstu (starsze pole; lepiej używać `next`) |
| `next` | object | Uporządkowana wskazówka o następnym kroku, obecna tylko przy błędach z określonym sposobem naprawy |

Ponowić można tylko `NETWORK_ERROR`, `RATE_LIMITED` i `API_ERROR`, a także `REDIACC_RATE_LIMITED` hostowanego serwera MCP po upływie liczby sekund podanej w komunikacie. Błędy uwierzytelniania, braku zasobu i nieprawidłowych argumentów trzeba najpierw naprawić.

### Kody z wywołań narzędzi MCP

Wynik narzędzia MCP zawiera ten sam kod błędu w `structuredContent.code`. Oprócz kodów kontraktu CLI warstwa MCP zgłasza pięć własnych, a serwer hostowany dodaje `REDIACC_RATE_LIMITED`.

| Kod | Znaczenie |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Dostęp agenta wygasł. Wynik zawiera `reauthUrl`, pod którym można uzyskać nowy. |
| `REDIACC_GRANT_REVOKED` | Dostęp został cofnięty na koncie. |
| `REDIACC_KEY_ROTATED` | Klucz konfiguracji zmieniono od czasu przyznania dostępu, więc dostęp wymaga ponownej autoryzacji. |
| `POLICY_DENIED` | Zgoda (opt-in) lub górna granica zasad organizacji nie pozwala na to narzędzie. |
| `NEEDS_CONFIRMATION` | Wywołanie wymaga potwierdzenia użytkownika, zanim zostanie wykonane. |
| `REDIACC_RATE_LIMITED` | Ponad 60 wywołań w ciągu minuty lub ponad 5 jednocześnie dla jednego dostępu. Komunikat podaje, ile sekund należy odczekać. |

Moduł wykonawczy, który uruchamia polecenie zmieniające konfigurację, może też odpowiedzieć `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` lub `AUDIT_UNAVAILABLE`, a sesja utracona przez moduł wykonawczy odpowiada `EXECUTOR_SESSION_UNKNOWN`. Zobacz [Proxy i moduł wykonawczy](/pl/docs/proxy-and-executor).

### Uporządkowane wskazówki o następnym kroku

Przy błędach takich jak `PRECONDITION_MISMATCH` pole `next` wymienia dokładne polecenia, które należy zaproponować użytkownikowi. Agent przekazuje `next.options[].run` dosłownie i nigdy nie wymyśla własnego polecenia.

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

`next.summary` to decyzja opisana w jednym wierszu, `next.options[]` zawiera możliwe warianty, a każdy wariant ma `description` i polecenie `run`.

### Wskazówka po błędzie i zgłoszenie

Po nieudanym poleceniu (każdy niezerowy kod wyjścia z wyjątkiem błędu użycia) `rdc` wypisuje na stderr `Unexpected? rdc feedback report --last`. W wyjściu JSON ta sama wskazówka trafia do `next.options[]`. Wskazówka nie pojawia się przy błędach użycia i przy nieudanych poleceniach `rdc feedback`. Ustawienie `REDIACC_FEEDBACK_HINT=0` ją wyłącza.

`rdc feedback report` wypisuje dokładnie to, co zostałoby wysłane. Nic nie jest wysyłane, dopóki nie podasz `--yes` lub człowiek nie potwierdzi.

## Przebieg próbny

Te polecenia przyjmują `--dry-run` i informują, co by się stało, z `"dryRun": true` w `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` i `repo sync download`. Inne polecenia, które go przyjmują, są wymienione w `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Przetwarzanie koperty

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

## Powiązane

- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
- [Szablon AGENTS.md](/pl/docs/agents-md-template)
- [Konfiguracja serwera MCP](/pl/docs/ai-agents-mcp)
- [Zdalny serwer MCP](/pl/docs/ai-agents-mcp-remote)
