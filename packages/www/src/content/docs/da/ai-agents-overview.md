---
title: Oversigt over integration af AI-agenter
description: "Sådan administrerer Claude Code, Cursor og Cline Rediacc-infrastruktur via rdc: JSON-output, introspektion for agenter og sikkerhedsværn."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: da
sourceHash: "4c3c7484defc7ea3"
---

Helt ærligt: `rdc` er fra starten bygget til at genkende agenter. Claude Code, Cursor, Cline: enhver AI-assistent, der kalder `rdc` i en subshell, får struktureret JSON-output, maskinlæsbare fejl og de værn, du ønsker til autonom administration af Rediacc-infrastruktur. Sådan virker integrationen.

## Hvorfor selvhosting og AI-agenter

Rediaccs arkitektur fungerer godt for agenter:

- **CLI først**: Hver handling er en `rdc`-kommando, ingen GUI er nødvendig
- **SSH-baseret**: Den protokol, agenter kender bedst fra deres træningsdata
- **JSON-output**: Alle kommandoer understøtter `--output json` med en ensartet konvolut
- **Docker-isolation**: Hvert repository får sin egen daemon og sit eget netværks-namespace
- **Kan scriptes**: `--yes` springer bekræftelser over, `--dry-run` viser destruktive handlinger på forhånd

## Måder at integrere på

### 1. Skabelonen AGENTS.md / CLAUDE.md

Den hurtigste måde at komme i gang på. Kopiér vores [AGENTS.md-skabelon](/da/docs/agents-md-template) til roden af dit projekt:

- `CLAUDE.md` til Claude Code
- `.cursorrules` til Cursor
- `.windsurfrules` til Windsurf

Læg den ind, og agenten har den fulde kommandoreference, baggrunden om arkitekturen og de konventioner, den skal bruge for at arbejde uden at gætte.

### 2. Pipeline med JSON-output

Når agenter kalder `rdc` i en subshell, skifter outputtet automatisk til JSON (registrering af non-TTY). Hvert JSON-svar bruger en ensartet konvolut:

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

Fejlsvar indeholder felterne `retryable` og `guidance`:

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

## Vigtige flag for agenter

| Flag | Formål |
|------|---------|
| `--output json` / `-o json` | Maskinlæsbart JSON-output |
| `--yes` / `-y` | Spring interaktive bekræftelser over |
| `--quiet` / `-q` | Undertryk informationsoutput på stderr |
| `--fields name,status` | Begræns outputtet til bestemte felter |
| `--dry-run` | Vis destruktive handlinger på forhånd uden at udføre dem |

## Sikkerhed og værn

CLI'en behandler ikke agenter på samme måde som et menneske ved terminalen. Følsomme handlinger kræver bevis for den aktuelle tilstand (flaget `--current`), redigering af hele konfigurationen afvises uden mulighed for at tilsidesætte det, og hver afvisning registreres i revisionsloggen. Referencen [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety) dækker den fulde firewalltabel, knowledge-gate-modellen, reglen om tilvalg OG politikkens loft og den hash-kædede revisionslog.

## Næste skridt

- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety): hvad agenter kan og ikke kan, knowledge-gate, revisionslog
- [Opsætning af Claude Code](/da/docs/ai-agents-claude-code): konfiguration af Claude Code trin for trin
- [Opsætning af Cursor](/da/docs/ai-agents-cursor): integration med Cursor IDE
- [Reference for JSON-output](/da/docs/ai-agents-json-output): komplet dokumentation af JSON-output
- [AGENTS.md-skabelon](/da/docs/agents-md-template): konfigurationsskabelon til agenter, klar til at kopiere
