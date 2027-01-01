---
title: Přehled integrace AI agentů
description: "Jak Claude Code, Cursor a Cline spravují infrastrukturu Rediacc přes rdc: výstup JSON, introspekce agentů a bezpečnostní pojistky."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: cs
sourceHash: "4c3c7484defc7ea3"
---

`rdc` od začátku počítá s agenty. Claude Code, Cursor, Cline: každý AI asistent, který volá `rdc` v subshellu, dostane strukturovaný výstup JSON, strojově čitelné chyby a pojistky, které při autonomní správě infrastruktury Rediacc potřebujete. Takto integrace funguje.

## Proč self-hosting a AI agenti

Architektura Rediacc agentům vyhovuje:

- **Především CLI**: Každá operace je příkaz `rdc`, grafické rozhraní není potřeba
- **Postaveno na SSH**: Protokol, který agenti znají z trénovacích dat nejlépe
- **Výstup JSON**: Všechny příkazy podporují `--output json` s jednotnou obálkou
- **Izolace pomocí Dockeru**: Každý repozitář má vlastního démona a vlastní síťový jmenný prostor
- **Skriptovatelnost**: `--yes` přeskočí potvrzení, `--dry-run` ukáže náhled destruktivních operací

## Způsoby integrace

### 1. Šablona AGENTS.md / CLAUDE.md

Nejrychlejší způsob, jak začít. Zkopírujte naši [šablonu AGENTS.md](/cs/docs/agents-md-template) do kořene svého projektu:

- `CLAUDE.md` pro Claude Code
- `.cursorrules` pro Cursor
- `.windsurfrules` pro Windsurf

Stačí ji vložit a agent má úplný přehled příkazů, popis architektury a konvence, které potřebuje, aby nemusel hádat.

### 2. Zpracování výstupu JSON

Když agenti volají `rdc` v subshellu, výstup se automaticky přepne na JSON (rozpozná se, že nejde o TTY). Každá odpověď JSON používá jednotnou obálku:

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

Chybové odpovědi obsahují pole `retryable` a `guidance`:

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

## Hlavní přepínače pro agenty

| Přepínač | Účel |
|------|---------|
| `--output json` / `-o json` | Strojově čitelný výstup JSON |
| `--yes` / `-y` | Přeskočí interaktivní potvrzení |
| `--quiet` / `-q` | Potlačí informační výstup na stderr |
| `--fields name,status` | Omezí výstup na vybraná pole |
| `--dry-run` | Ukáže náhled destruktivních operací, aniž by je provedl |

## Bezpečnost a pojistky

CLI se k agentům nechová stejně jako k člověku u terminálu. Citlivé operace vyžadují důkaz o současném stavu (přepínač `--current`), úpravy celé konfigurace jsou odmítnuty bez možnosti výjimky a každé odmítnutí se zapisuje do auditního logu. Referenční stránka [Bezpečnost a pojistky AI agentů](/cs/docs/ai-agents-safety) obsahuje úplnou tabulku firewallu, model ověřování znalosti, pravidlo souhlasu spojeného se stropem daným pravidly a auditní log s řetězením hashů.

## Další kroky

- [Bezpečnost a pojistky AI agentů](/cs/docs/ai-agents-safety): co agenti smějí a nesmějí, ověřování znalosti, auditní log
- [Průvodce nastavením Claude Code](/cs/docs/ai-agents-claude-code): konfigurace Claude Code krok za krokem
- [Průvodce nastavením editoru Cursor](/cs/docs/ai-agents-cursor): integrace s IDE Cursor
- [Referenční popis výstupu JSON](/cs/docs/ai-agents-json-output): úplná dokumentace výstupu JSON
- [Šablona AGENTS.md](/cs/docs/agents-md-template): šablona konfigurace agenta ke zkopírování
