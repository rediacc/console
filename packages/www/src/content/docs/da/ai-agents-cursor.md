---
title: "Opsætning af Cursor"
description: "Konfigurer Cursor IDE til at arbejde med Rediacc-infrastruktur ved hjælp af .cursorrules og terminalintegration."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: da
sourceHash: "edd35d6dee0db98a"
---

Kort fortalt: `.cursorrules` indlæser Rediacc-kontekst i Cursors AI, og terminalen lader den køre `rdc`-kommandoer mod dine rigtige maskiner.

## Hurtig opsætning

1. Installer CLI'en: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Kopiér [AGENTS.md-skabelonen](/da/docs/agents-md-template) til roden af dit projekt som `.cursorrules`
3. Åbn projektet i Cursor

Cursor læser `.cursorrules` ved opstart. Vær opmærksom på, at kontekstvinduet er begrænset, så lad filen handle om dine faktiske maskiner og repositories frem for generisk standardtekst.

## Konfiguration af .cursorrules

Opret `.cursorrules` i roden af dit projekt med konteksten for Rediacc-infrastrukturen. Se den fulde [AGENTS.md-skabelon](/da/docs/agents-md-template) for en komplet version.

De vigtigste afsnit, du bør have med:

- CLI-værktøjets navn (`rdc`) og installationen af det
- Almindelige kommandoer med flaget `--output json`
- Oversigt over arkitekturen (isolation af repositories, Docker-daemoner)

## Terminalintegration

Cursor kan udføre `rdc`-kommandoer gennem sin indbyggede terminal. Typiske mønstre:

### Kontrollér status

Spørg Cursor: *"Kontrollér status for min produktionsserver"*

Cursor kører i terminalen:
```bash
rdc machine status prod-1 -o json
```

### Udrul ændringer

Spørg Cursor: *"Udrul den opdaterede nextcloud-konfiguration"*

Cursor kører i terminalen:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Vis logfiler

Spørg Cursor: *"Vis mig de seneste logfiler fra mail-containeren"*

Cursor kører i terminalen:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Indstillinger for arbejdsområdet

Til teamprojekter kan du tilføje Cursor-indstillinger for Rediacc i `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Tips

- Cursors Composer-tilstand fungerer godt til infrastrukturopgaver i flere trin
- Brug `@terminal` i Cursors chat til at henvise til det seneste output i terminalen
- Kommandoen `rdc --help-all` giver Cursor en komplet kommandoreference
- Kombiner `.cursorrules` med en `CLAUDE.md`-fil for størst mulig kompatibilitet på tværs af AI-værktøjer
