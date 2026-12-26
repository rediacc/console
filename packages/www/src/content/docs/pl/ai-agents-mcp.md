---
title: Konfiguracja serwera MCP
description: Połącz agentów AI z infrastrukturą Rediacc za pomocą serwera Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: pl
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) pozwala agentowi AI wywoływać operacje `rdc` jako narzędzia, zamiast wpisywać polecenia w powłoce. Rediacc oferuje dwa serwery MCP korzystające z jednego rejestru narzędzi: serwer lokalny, który działa na komputerze użytkownika, oraz serwer zdalny, na którym każdy agent korzysta z jednego własnego dostępu.

| Serwer | Transport | Uruchamiany przez | Narzędzia |
|---|---|---|---|
| Lokalny | stdio | `rdc mcp serve`, uruchamiany przez agenta | Wszystkie narzędzia |
| Zdalny | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Wszystkie oprócz [narzędzi tylko lokalnych](/pl/docs/ai-agents-mcp-tools#local-only-tools) |

Serwer lokalny wymaga zainstalowanego `rdc` z co najmniej jedną skonfigurowaną maszyną. Serwer zdalny wymaga dostępu agenta do konfiguracji.

## Serwer lokalny

`rdc mcp serve` uruchamia serwer MCP przez stdio. Agent uruchamia go jako podproces, a każde wywołanie narzędzia wykonuje odpowiednie polecenie `rdc` z istniejącą konfiguracją i kluczami SSH. Między wywołaniami nic nie jest przechowywane.

### Claude Code

1. Dodaj serwer do pliku `.mcp.json` w projekcie:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Aby użyć nazwanej konfiguracji, dopisz `"--config", "production"` do `args`.
3. Uruchom ponownie Claude Code, aby wczytał serwer.

### Cursor

1. Otwórz Settings, następnie MCP Servers, a potem Add Server.
2. Ustaw nazwę na `rdc`, polecenie na `rdc mcp serve`, a transport na stdio.

### Opcje

| Opcja | Wartość domyślna | Opis |
|--------|---------|-------------|
| `--config <name>` | Konfiguracja domyślna | Nazwana konfiguracja dla każdego polecenia |
| `--timeout <ms>` | `120000` | Limit czasu polecenia w milisekundach |

Polecenie, które trwa dłużej niż ten limit, zwraca uchwyt zadania. Agent śledzi je za pomocą `job_wait` i `job_logs` aż do zakończenia zadania.

## Serwer zdalny

W każdym regionie działa jeden serwer MCP. Każdy agent łączy się z adresem URL jednego dostępu agenta, który określa konfigurację, datę wygaśnięcia i zakres: ustawienie „tylko do odczytu”, listę dozwolonych narzędzi oraz wzorce nazw maszyn i repozytoriów. Klienci interaktywni, tacy jak claude.ai, logują się przez OAuth, a agenci działający bez interfejsu wysyłają token bearer agenta. Dane uwierzytelniające, czas życia tokenów, regiony i limity zapytań opisuje strona [Zdalny serwer MCP](/pl/docs/ai-agents-mcp-remote).

## Narzędzia

[Opis narzędzi](/pl/docs/ai-agents-mcp-tools) wymienia każde narzędzie wraz z opisem i informacją, czy jest destrukcyjne, oraz przykładowe rozmowy.

Gdy agent się łączy, serwer wysyła krótkie wprowadzenie: czym są oryginał i fork, co wolno temu połączeniu i co zrobić po odmowie. Narzędzie `help` przeszukuje wszystkie polecenia `rdc` i angielską dokumentację. Odpowiada dokładnym wierszem polecenia, narzędziem, które je uruchamia, jeśli takie istnieje, oraz stroną dokumentacji. Ma je każde połączenie, a samo narzędzie niczego nie zmienia.

Niektóre aplikacje AI wczytują wszystkie narzędzia serwera naraz. Dla nich wybierz przy tworzeniu dostępu **Wpisz 20 najważniejszych narzędzi**. Aplikacje, które wyszukują narzędzia w razie potrzeby, działają najlepiej z pełną listą.

Odrzucone wywołanie mówi, czego brakuje, a jeśli człowiek może coś zrobić, podaje polecenie lub stronę.

## Bezpieczeństwo

Repozytoria nadrzędne (oryginalne) pozostają zamknięte dla agenta, chyba że człowiek wyrazi na to zgodę przed uruchomieniem agenta, i tylko tam, gdzie pozwalają na to zasady organizacji. Forki nie wymagają zgody.

1. Wyeksportuj zgodę w terminalu przed uruchomieniem agenta, który hostuje serwer:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Uruchom agenta z tego samego terminala.

Zmienna ustawiona przez agenta w trakcie sesji się nie liczy. Sekrety repozytorium można przez MCP odczytać jako skróty, ale nigdy nie można ich zapisać: agent przekazuje człowiekowi polecenie z pola `next.options[].run` w błędzie. Zobacz [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety) i [Sekrety repozytorium](/pl/docs/repositories-secrets).

Tekst, który czyta agent, na przykład plik lub log, może zawierać polecenie napisane przez kogoś innego. W forku agent może je wykonać bez pytania człowieka, a fork zawiera kopię danych oryginału. Dla agenta, który czyta pliki z niezaufanego źródła, użyj zdalnego serwera z dostępem tylko do odczytu. Odrzuca on każdą zmianę, a agent nie może uruchomić w repozytorium własnego polecenia. Może uruchomić kontrolę stanu, którą ma samo repozytorium.

## Powiązane

- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
- [Konfiguracja Claude Code](/pl/docs/ai-agents-claude-code)
- [Dokumentacja wyjścia JSON](/pl/docs/ai-agents-json-output)
