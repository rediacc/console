---
title: Konfigurationsguide för Cursor
description: Konfigurera Cursor IDE för arbete mot Rediacc-infrastruktur med .cursorrules och terminalintegration.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: sv
sourceHash: "edd35d6dee0db98a"
---

Kort sagt: `.cursorrules` läser in Rediacc-kontext i Cursors AI, och terminalen låter den köra `rdc`-kommandon mot dina riktiga maskiner.

## Snabbstart

1. Installera CLI:t: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Kopiera [AGENTS.md-mallen](/sv/docs/agents-md-template) till projektets rot som `.cursorrules`
3. Öppna projektet i Cursor

Cursor läser `.cursorrules` vid start. Tänk på att kontextfönstret har en gräns, så låt filen handla om dina egna maskiner och repon i stället för allmän standardtext.

## Konfiguration av .cursorrules

Skapa `.cursorrules` i projektets rot med kontexten om Rediacc-infrastrukturen. En fullständig version finns i [AGENTS.md-mallen](/sv/docs/agents-md-template).

De viktigaste avsnitten att ta med:

- CLI-verktygets namn (`rdc`) och installationen
- Vanliga kommandon med flaggan `--output json`
- Översikt över arkitekturen (isolering av repositoryn, Docker-daemoner)

## Terminalintegration

Cursor kan köra `rdc`-kommandon i sin inbyggda terminal. Vanliga mönster:

### Kontrollera status

Be Cursor: *"Kontrollera statusen för min produktionsserver"*

Cursor kör i terminalen:
```bash
rdc machine status prod-1 -o json
```

### Driftsätta ändringar

Be Cursor: *"Driftsätt den uppdaterade konfigurationen för nextcloud"*

Cursor kör i terminalen:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Visa loggar

Be Cursor: *"Visa de senaste loggarna från mail-containern"*

Cursor kör i terminalen:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Inställningar för arbetsytan

För teamprojekt kan du lägga in Rediacc-specifika Cursor-inställningar i `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Tips

- Cursors Composer-läge passar bra för infrastrukturuppgifter i flera steg
- Skriv `@terminal` i Cursors chatt för att hänvisa till senaste utdata i terminalen
- Kommandot `rdc --help-all` ger Cursor en fullständig kommandoreferens
- Kombinera `.cursorrules` med en `CLAUDE.md`-fil för bästa kompatibilitet mellan olika AI-verktyg
