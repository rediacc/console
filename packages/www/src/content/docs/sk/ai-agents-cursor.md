---
title: Návod na nastavenie editora Cursor
description: Nastavte prostredie Cursor IDE na prácu s infraštruktúrou Rediacc pomocou súboru .cursorrules a integrácie terminálu.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: sk
sourceHash: "edd35d6dee0db98a"
---

Stručne: `.cursorrules` načíta kontext Rediacc do AI editora Cursor a terminál mu umožní spúšťať príkazy `rdc` na vašich skutočných strojoch.

## Rýchle nastavenie

1. Nainštalujte CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Skopírujte [šablónu AGENTS.md](/sk/docs/agents-md-template) do koreňového priečinka projektu ako `.cursorrules`
3. Otvorte projekt v editore Cursor

Cursor číta `.cursorrules` pri spustení. Pozor: platia limity kontextového okna, preto v súbore opisujte svoje skutočné stroje a repozitáre, nie všeobecný vzorový text.

## Konfigurácia .cursorrules

V koreňovom priečinku projektu vytvorte súbor `.cursorrules` s kontextom infraštruktúry Rediacc. Úplnú verziu nájdete v [šablóne AGENTS.md](/sk/docs/agents-md-template).

Hlavné časti, ktoré treba zahrnúť:

- Názov nástroja CLI (`rdc`) a jeho inštalácia
- Bežné príkazy s prepínačom `--output json`
- Prehľad architektúry (izolácia repozitárov, démony Docker)

## Integrácia terminálu

Cursor dokáže spúšťať príkazy `rdc` vo vstavanom termináli. Bežné postupy:

### Kontrola stavu

Povedzte editoru Cursor: *„Skontroluj stav môjho produkčného servera“*

Cursor spustí v termináli:
```bash
rdc machine status prod-1 -o json
```

### Nasadenie zmien

Povedzte editoru Cursor: *„Nasaď upravenú konfiguráciu nextcloud“*

Cursor spustí v termináli:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Zobrazenie záznamov

Povedzte editoru Cursor: *„Ukáž mi posledné záznamy kontajnera mail“*

Cursor spustí v termináli:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Nastavenia pracovného priestoru

V tímových projektoch pridajte nastavenia editora Cursor pre Rediacc do `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Tipy

- Režim Composer v editore Cursor sa dobre hodí na viackrokové úlohy s infraštruktúrou
- Cez `@terminal` v chate editora Cursor sa odkážete na posledný výstup terminálu
- Príkaz `rdc --help-all` poskytne editoru Cursor úplnú referenciu príkazov
- Skombinujte `.cursorrules` so súborom `CLAUDE.md`, aby kontext fungoval v čo najväčšom počte nástrojov AI
