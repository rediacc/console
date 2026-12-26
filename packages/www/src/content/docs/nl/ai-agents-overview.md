---
title: Overzicht van de integratie met AI-agents
description: "Hoe Claude Code, Cursor en Cline via rdc de Rediacc-infrastructuur beheren: JSON-uitvoer, introspectie voor agents en veiligheidsvangrails."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: nl
sourceHash: "4c3c7484defc7ea3"
---

`rdc` is van het begin af aan ontworpen met agents in gedachten. Claude Code, Cursor, Cline: elke AI-assistent die `rdc` in een subshell aanroept, krijgt gestructureerde JSON-uitvoer, machineleesbare fouten en de vangrails die u wilt bij zelfstandig beheer van de Rediacc-infrastructuur. Zo werkt de integratie.

## Waarom self-hosted en AI-agents samengaan

De architectuur van Rediacc werkt goed voor agents:

- **CLI eerst**: elke bewerking is een `rdc`-opdracht, een grafische interface is niet nodig
- **Op SSH gebaseerd**: het protocol dat agents het beste kennen uit hun trainingsgegevens
- **JSON-uitvoer**: alle opdrachten ondersteunen `--output json` met een vaste envelop
- **Docker-isolatie**: elke repository krijgt een eigen daemon en netwerk-namespace
- **Scriptbaar**: `--yes` slaat bevestigingen over, `--dry-run` toont vooraf wat destructieve bewerkingen doen

## Manieren om te integreren

### 1. Sjabloon AGENTS.md / CLAUDE.md

De snelste manier om te beginnen. Kopieer ons [AGENTS.md-sjabloon](/nl/docs/agents-md-template) naar de hoofdmap van uw project:

- `CLAUDE.md` voor Claude Code
- `.cursorrules` voor Cursor
- `.windsurfrules` voor Windsurf

Zet het bestand daar neer en de agent heeft de volledige opdrachtreferentie, de context van de architectuur en de conventies die hij nodig heeft om zonder gokken te werken.

### 2. Pipeline met JSON-uitvoer

Wanneer agents `rdc` in een subshell aanroepen, schakelt de uitvoer automatisch over op JSON (`rdc` herkent dat er geen TTY is). Elk JSON-antwoord gebruikt dezelfde envelop:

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

Foutantwoorden bevatten de velden `retryable` en `guidance`:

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

## Belangrijke opties voor agents

| Optie | Doel |
|------|---------|
| `--output json` / `-o json` | Machineleesbare JSON-uitvoer |
| `--yes` / `-y` | Interactieve bevestigingen overslaan |
| `--quiet` / `-q` | Informatieve uitvoer naar stderr onderdrukken |
| `--fields name,status` | Uitvoer beperken tot bepaalde velden |
| `--dry-run` | Destructieve bewerkingen vooraf bekijken zonder ze uit te voeren |

## Veiligheid en vangrails

De CLI behandelt agents niet hetzelfde als een mens aan de terminal. Gevoelige bewerkingen vragen een bewijs van de huidige toestand (de optie `--current`), bewerkingen van de hele configuratie worden geweigerd zonder mogelijkheid tot omzeilen, en elke weigering wordt in het auditlogboek vastgelegd. De referentie [Veiligheid en vangrails voor AI-agents](/nl/docs/ai-agents-safety) behandelt de volledige firewalltabel, het model met de kenniscontrole (knowledge-gate), de regel van opt-in EN beleidsplafond en het auditlogboek met hashketen.

## Volgende stappen

- [Veiligheid en vangrails voor AI-agents](/nl/docs/ai-agents-safety): wat agents wel en niet kunnen, de kenniscontrole, het auditlogboek
- [Claude Code instellen](/nl/docs/ai-agents-claude-code): Claude Code stap voor stap configureren
- [Cursor instellen](/nl/docs/ai-agents-cursor): integratie met de Cursor-IDE
- [Referentie voor JSON-uitvoer](/nl/docs/ai-agents-json-output): volledige documentatie van de JSON-uitvoer
- [AGENTS.md-sjabloon](/nl/docs/agents-md-template): configuratiesjabloon voor agents om te kopiëren en te plakken
