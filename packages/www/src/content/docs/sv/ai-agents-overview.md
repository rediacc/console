---
title: Översikt över integration med AI-agenter
description: "Så hanterar Claude Code, Cursor och Cline Rediacc-infrastruktur via rdc: JSON-utdata, introspektion för agenter och säkerhetsspärrar."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: sv
sourceHash: "4c3c7484defc7ea3"
---

`rdc` är byggt för att känna av agenter. Claude Code, Cursor, Cline: varje AI-assistent som anropar `rdc` i ett underskal får strukturerade JSON-utdata, maskinläsbara fel och de spärrar du vill ha när Rediacc-infrastruktur hanteras autonomt. Så här fungerar integrationen.

## Varför egen drift och AI-agenter

Rediaccs arkitektur passar agenter bra:

- **CLI först**: Varje åtgärd är ett `rdc`-kommando, inget grafiskt gränssnitt behövs
- **Bygger på SSH**: Det protokoll som agenter kan bäst från sina träningsdata
- **JSON-utdata**: Alla kommandon stöder `--output json` med ett enhetligt hölje
- **Docker-isolering**: Varje repository får en egen daemon och en egen nätverksnamnrymd
- **Går att skripta**: `--yes` hoppar över bekräftelser, `--dry-run` förhandsvisar destruktiva åtgärder

## Sätt att integrera

### 1. Mallen AGENTS.md / CLAUDE.md

Det snabbaste sättet att komma igång. Kopiera vår [AGENTS.md-mall](/sv/docs/agents-md-template) till roten av ditt projekt:

- `CLAUDE.md` för Claude Code
- `.cursorrules` för Cursor
- `.windsurfrules` för Windsurf

Lägg in den, så har agenten hela kommandoreferensen, bilden av arkitekturen och de konventioner den behöver för att arbeta utan att gissa.

### 2. Flöde med JSON-utdata

När agenter anropar `rdc` i ett underskal går utdata automatiskt över till JSON (CLI:t känner av att ingen terminal används). Varje JSON-svar har samma hölje:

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

Felsvar innehåller fälten `retryable` och `guidance`:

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

## Viktiga flaggor för agenter

| Flagga | Syfte |
|------|---------|
| `--output json` / `-o json` | Maskinläsbara JSON-utdata |
| `--yes` / `-y` | Hoppa över interaktiva bekräftelser |
| `--quiet` / `-q` | Dölj informationsmeddelanden på stderr |
| `--fields name,status` | Begränsa utdata till vissa fält |
| `--dry-run` | Förhandsvisa destruktiva åtgärder utan att köra dem |

## Säkerhet och spärrar

CLI:t behandlar inte agenter på samma sätt som en människa vid terminalen. Känsliga åtgärder kräver bevis på det nuvarande värdet (flaggan `--current`), redigering av hela konfigurationen nekas utan undantag, och varje nekande loggas i granskningsloggen. Referensen [Säkerhet och spärrar för AI-agenter](/sv/docs/ai-agents-safety) visar hela brandväggstabellen, modellen med kunskapsspärr, regeln att både opt-in och policytaket måste tillåta åtgärden samt den hashkedjade granskningsloggen.

## Nästa steg

- [Säkerhet och spärrar för AI-agenter](/sv/docs/ai-agents-safety): vad agenter får och inte får göra, kunskapsspärr, granskningslogg
- [Konfigurationsguide för Claude Code](/sv/docs/ai-agents-claude-code): konfigurera Claude Code steg för steg
- [Konfigurationsguide för Cursor](/sv/docs/ai-agents-cursor): integration med Cursor IDE
- [Referens för JSON-utdata](/sv/docs/ai-agents-json-output): fullständig dokumentation om JSON-utdata
- [AGENTS.md-mall](/sv/docs/agents-md-template): konfigurationsmall för agenter att kopiera och klistra in
