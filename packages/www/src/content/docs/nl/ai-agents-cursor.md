---
title: Cursor instellen
description: Stel de Cursor-IDE in om met Rediacc-infrastructuur te werken via .cursorrules en terminalintegratie.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: nl
sourceHash: "edd35d6dee0db98a"
---

Kort gezegd: `.cursorrules` laadt de Rediacc-context in de AI van Cursor; via de terminal kan Cursor `rdc`-opdrachten uitvoeren op uw eigen machines.

## Snel instellen

1. Installeer de CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Kopieer het [AGENTS.md-sjabloon](/nl/docs/agents-md-template) als `.cursorrules` naar de hoofdmap van uw project
3. Open het project in Cursor

Cursor leest `.cursorrules` bij het opstarten. Let op: het contextvenster is beperkt, dus houd het bestand gericht op uw eigen machines en repository's in plaats van op algemene standaardtekst.

## Configuratie van .cursorrules

Maak in de hoofdmap van uw project een `.cursorrules` met de context van de Rediacc-infrastructuur. Zie de volledige [AGENTS.md-sjabloon](/nl/docs/agents-md-template) voor een complete versie.

De belangrijkste onderdelen om op te nemen:

- Naam van de CLI-tool (`rdc`) en installatie
- Veelgebruikte opdrachten met de optie `--output json`
- Overzicht van de architectuur (isolatie van repository's, Docker-daemons)

## Terminalintegratie

Cursor kan `rdc`-opdrachten uitvoeren via de ingebouwde terminal. Veelvoorkomende patronen:

### Status controleren

Vraag Cursor: *“Controleer de status van mijn productieserver”*

Cursor voert in de terminal uit:
```bash
rdc machine status prod-1 -o json
```

### Wijzigingen deployen

Vraag Cursor: *“Deploy de bijgewerkte nextcloud-configuratie”*

Cursor voert in de terminal uit:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Logs bekijken

Vraag Cursor: *“Laat me de recente logs van de mailcontainer zien”*

Cursor voert in de terminal uit:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Instellingen voor de werkruimte

Voeg bij teamprojecten Rediacc-specifieke Cursor-instellingen toe aan `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Tips

- De Composer-modus van Cursor werkt goed voor infrastructuurtaken met meerdere stappen
- Gebruik `@terminal` in de chat van Cursor om naar recente uitvoer van de terminal te verwijzen
- De opdracht `rdc --help-all` geeft Cursor een volledig overzicht van alle opdrachten
- Combineer `.cursorrules` met een `CLAUDE.md`-bestand voor maximale compatibiliteit tussen AI-tools
