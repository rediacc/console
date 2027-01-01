---
title: Průvodce nastavením editoru Cursor
description: Nastavte editor Cursor pro práci s infrastrukturou Rediacc pomocí .cursorrules a integrace s terminálem.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: cs
sourceHash: "edd35d6dee0db98a"
---

Stručně: `.cursorrules` načte do AI v editoru Cursor kontext Rediacc a terminál jí umožní spouštět příkazy `rdc` přímo na vašich skutečných strojích.

## Rychlé nastavení

1. Nainstalujte CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Zkopírujte [šablonu AGENTS.md](/cs/docs/agents-md-template) do kořene projektu jako `.cursorrules`
3. Otevřete projekt v editoru Cursor

Cursor čte `.cursorrules` při spuštění. Kontextové okno má omezenou velikost, proto v souboru popište své skutečné stroje a repozitáře a vynechte obecné texty.

## Konfigurace .cursorrules

V kořeni projektu vytvořte `.cursorrules` s kontextem infrastruktury Rediacc. Úplnou verzi najdete v [šabloně AGENTS.md](/cs/docs/agents-md-template).

Zahrňte hlavně tyto části:

- Název nástroje CLI (`rdc`) a instalaci
- Běžné příkazy s přepínačem `--output json`
- Přehled architektury (izolace repozitářů, démoni Dockeru)

## Integrace s terminálem

Cursor umí spouštět příkazy `rdc` ve vestavěném terminálu. Obvyklé případy:

### Kontrola stavu

Zadejte editoru Cursor: *„Zkontroluj stav mého produkčního serveru“*

Cursor v terminálu spustí:
```bash
rdc machine status prod-1 -o json
```

### Nasazení změn

Zadejte editoru Cursor: *„Nasaď upravenou konfiguraci nextcloud“*

Cursor v terminálu spustí:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Zobrazení logů

Zadejte editoru Cursor: *„Ukaž mi poslední logy kontejneru mail“*

Cursor v terminálu spustí:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Nastavení pracovního prostoru

U týmových projektů přidejte nastavení editoru Cursor pro Rediacc do `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Tipy

- Režim Composer v editoru Cursor se dobře hodí pro vícekrokové úlohy s infrastrukturou
- Na nedávný výstup terminálu odkážete v chatu editoru Cursor pomocí `@terminal`
- Příkaz `rdc --help-all` dá editoru Cursor úplný přehled příkazů
- Aby kontext fungoval v co nejvíce nástrojích AI, použijte `.cursorrules` společně se souborem `CLAUDE.md`
