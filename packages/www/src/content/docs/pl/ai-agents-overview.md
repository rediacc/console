---
title: "Integracja z agentami AI: przegląd"
description: "Jak Claude Code, Cursor i Cline zarządzają infrastrukturą Rediacc przez rdc: wyjście JSON, introspekcja agentów i zabezpieczenia."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: pl
sourceHash: "4c3c7484defc7ea3"
---

Szczerze mówiąc, `rdc` od początku projektowano z myślą o agentach. Claude Code, Cursor, Cline: każdy asystent AI, który wywołuje `rdc` w podpowłoce, dostaje ustrukturyzowane wyjście JSON, błędy czytelne dla maszyn i zabezpieczenia, których oczekujesz przy autonomicznym zarządzaniu infrastrukturą Rediacc. Tak działa ta integracja.

## Dlaczego własne serwery i agenci AI

Architektura Rediacc dobrze sprawdza się z agentami:

- **Najpierw CLI**: każda operacja to polecenie `rdc`, bez potrzeby korzystania z GUI
- **Oparcie na SSH**: protokół, który agenci znają najlepiej z danych treningowych
- **Wyjście JSON**: wszystkie polecenia obsługują `--output json` ze spójną strukturą
- **Izolacja Docker**: każde repozytorium ma własnego demona i własną przestrzeń nazw sieci
- **Możliwość skryptowania**: `--yes` pomija potwierdzenia, `--dry-run` pokazuje podgląd operacji niszczących

## Sposoby integracji

### 1. Szablon AGENTS.md / CLAUDE.md

Najszybszy sposób na start. Skopiuj nasz [szablon AGENTS.md](/pl/docs/agents-md-template) do katalogu głównego projektu:

- `CLAUDE.md` dla Claude Code
- `.cursorrules` dla Cursor
- `.windsurfrules` dla Windsurf

Wrzuć go do projektu, a agent dostanie pełny opis poleceń, kontekst architektury i konwencje potrzebne do pracy bez zgadywania.

### 2. Potok z wyjściem JSON

Gdy agenci wywołują `rdc` w podpowłoce, wyjście automatycznie przełącza się na JSON (wykrywanie braku TTY). Każda odpowiedź JSON ma spójną strukturę:

```json
{
  "success": true,
  "command": "machine query",
  "data": { ... },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 42 }
}
```

Odpowiedzi z błędem zawierają pola `retryable` i `guidance`:

```json
{
  "success": false,
  "errors": [{
    "code": "NOT_FOUND",
    "message": "Machine \"prod-2\" not found",
    "retryable": false,
    "guidance": "Verify the resource name with \"rdc machine status\" or \"rdc repo list\""
  }]
}
```

## Najważniejsze opcje dla agentów

| Opcja | Do czego służy |
|------|---------|
| `--output json` / `-o json` | Wyjście JSON czytelne dla maszyn |
| `--yes` / `-y` | Pomija interaktywne potwierdzenia |
| `--quiet` / `-q` | Wycisza komunikaty informacyjne na stderr |
| `--fields name,status` | Ogranicza wyjście do wybranych pól |
| `--dry-run` | Pokazuje podgląd operacji niszczących bez ich wykonywania |

## Bezpieczeństwo i zabezpieczenia

CLI nie traktuje agentów tak samo jak człowieka przy terminalu. Operacje wrażliwe wymagają dowodu znajomości obecnego stanu (opcja `--current`), edycja całej konfiguracji jest odrzucana bez możliwości obejścia, a każda odmowa trafia do dziennika audytu. Opis [bezpieczeństwa i zabezpieczeń agentów AI](/pl/docs/ai-agents-safety) obejmuje pełną tabelę reguł zapory, model bramki wiedzy, regułę „zgoda i górna granica zasad” oraz dziennik audytu z łańcuchem skrótów.

## Co dalej

- [Bezpieczeństwo i zabezpieczenia agentów AI](/pl/docs/ai-agents-safety): co agenci mogą, a czego nie mogą robić, bramka wiedzy, dziennik audytu
- [Konfiguracja Claude Code](/pl/docs/ai-agents-claude-code): konfiguracja Claude Code krok po kroku
- [Konfiguracja Cursora](/pl/docs/ai-agents-cursor): integracja z Cursor IDE
- [Dokumentacja wyjścia JSON](/pl/docs/ai-agents-json-output): pełny opis formatu JSON
- [Szablon AGENTS.md](/pl/docs/agents-md-template): gotowy do skopiowania szablon konfiguracji agenta
