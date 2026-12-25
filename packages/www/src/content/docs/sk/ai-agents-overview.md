---
title: Prehľad integrácie AI agentov
description: "Ako Claude Code, Cursor a Cline spravujú infraštruktúru Rediacc cez rdc: výstup JSON, introspekcia agentov a bezpečnostné poistky."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: sk
sourceHash: "4c3c7484defc7ea3"
---

Povedzme to rovno: `rdc` od začiatku počíta s agentmi. Claude Code, Cursor, Cline: každý AI asistent, ktorý volá `rdc` v podriadenom shelli, dostane štruktúrovaný výstup JSON, strojovo čitateľné chyby a poistky, aké chcete mať pri autonómnej správe infraštruktúry Rediacc. Takto integrácia funguje.

## Prečo vlastný hosting a AI agenti

Architektúra Rediacc agentom vyhovuje:

- **Všetko cez CLI**: každá operácia je príkaz `rdc`, grafické rozhranie netreba
- **Založené na SSH**: protokol, ktorý agenti z trénovacích údajov poznajú najlepšie
- **Výstup JSON**: všetky príkazy podporujú `--output json` s jednotnou obálkou
- **Izolácia Docker**: každý repozitár má vlastného démona a sieťový menný priestor
- **Skriptovateľnosť**: `--yes` preskočí potvrdenia, `--dry-run` ukáže náhľad deštruktívnych operácií

## Spôsoby integrácie

### 1. Šablóna AGENTS.md / CLAUDE.md

Najrýchlejší spôsob, ako začať. Skopírujte našu [šablónu AGENTS.md](/sk/docs/agents-md-template) do koreňového priečinka projektu:

- `CLAUDE.md` pre Claude Code
- `.cursorrules` pre Cursor
- `.windsurfrules` pre Windsurf

Stačí ju tam vložiť a agent má kompletnú referenciu príkazov, kontext architektúry aj konvencie, ktoré potrebuje, aby nemusel hádať.

### 2. Spracovanie výstupu JSON

Keď agenti volajú `rdc` v podriadenom shelli, výstup sa automaticky prepne na JSON (zistí sa, že nejde o TTY). Každá odpoveď JSON používa jednotnú obálku:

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

Chybové odpovede obsahujú polia `retryable` a `guidance`:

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

## Dôležité prepínače pre agentov

| Prepínač | Účel |
|------|---------|
| `--output json` / `-o json` | Strojovo čitateľný výstup JSON |
| `--yes` / `-y` | Preskočí interaktívne potvrdenia |
| `--quiet` / `-q` | Potlačí informačný výstup na stderr |
| `--fields name,status` | Obmedzí výstup na vybrané polia |
| `--dry-run` | Ukáže náhľad deštruktívnych operácií bez ich vykonania |

## Bezpečnosť a poistky

CLI sa k agentom nespráva rovnako ako k človeku pri termináli. Citlivé operácie vyžadujú dôkaz o aktuálnom stave (prepínač `--current`), úpravy celej konfigurácie sa odmietajú bez možnosti výnimky a každé odmietnutie sa zapisuje do auditného záznamu. Referencia [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety) obsahuje celú tabuľku firewallu, model preukázania znalosti, pravidlo, že musí platiť výslovné povolenie A ZÁROVEŇ strop politiky a auditný záznam zreťazený hašmi.

## Ďalšie kroky

- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety): čo agenti môžu a nemôžu, preukázanie znalosti, auditný záznam
- [Návod na nastavenie Claude Code](/sk/docs/ai-agents-claude-code): konfigurácia Claude Code krok za krokom
- [Návod na nastavenie editora Cursor](/sk/docs/ai-agents-cursor): integrácia s IDE Cursor
- [Referencia výstupu JSON](/sk/docs/ai-agents-json-output): kompletná dokumentácia výstupu JSON
- [Šablóna AGENTS.md](/sk/docs/agents-md-template): konfiguračná šablóna pre agentov na skopírovanie
