---
title: Ghid de configurare Cursor
description: Configurați Cursor IDE pentru lucrul cu infrastructura Rediacc, prin .cursorrules și terminalul integrat.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: ro
sourceHash: "edd35d6dee0db98a"
---

Pe scurt: `.cursorrules` încarcă în AI-ul din Cursor contextul Rediacc, iar terminalul îi permite să ruleze comenzi `rdc` pe sistemele dumneavoastră reale.

## Configurare rapidă

1. Instalați CLI-ul: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Copiați [șablonul AGENTS.md](/ro/docs/agents-md-template) în rădăcina proiectului, cu numele `.cursorrules`
3. Deschideți proiectul în Cursor

Cursor citește `.cursorrules` la pornire. Fereastra de context are limite, așa că păstrați fișierul concentrat pe sistemele și depozitele dumneavoastră reale, nu pe text generic.

## Configurarea .cursorrules

Creați `.cursorrules` în rădăcina proiectului, cu contextul infrastructurii Rediacc. Pentru o versiune completă, vedeți [șablonul AGENTS.md](/ro/docs/agents-md-template).

Secțiunile principale de inclus:

- Numele instrumentului CLI (`rdc`) și instalarea
- Comenzile frecvente, cu opțiunea `--output json`
- Prezentarea arhitecturii (izolarea depozitelor, daemoni Docker)

## Integrarea cu terminalul

Cursor poate executa comenzi `rdc` prin terminalul integrat. Exemple uzuale:

### Verificarea stării

Cereți-i lui Cursor: *„Verifică starea serverului meu de producție”*

Cursor rulează în terminal:
```bash
rdc machine status prod-1 -o json
```

### Implementarea modificărilor

Cereți-i lui Cursor: *„Implementează configurația actualizată pentru nextcloud”*

Cursor rulează în terminal:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Vizualizarea jurnalelor

Cereți-i lui Cursor: *„Arată-mi jurnalele recente ale containerului mail”*

Cursor rulează în terminal:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Setările spațiului de lucru

Pentru proiecte de echipă, adăugați setări Cursor specifice Rediacc în `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Sfaturi

- Modul Composer din Cursor funcționează bine pentru sarcini de infrastructură cu mai mulți pași
- Folosiți `@terminal` în chatul din Cursor ca să trimiteți la ultimele rezultate din terminal
- Comanda `rdc --help-all` îi oferă lui Cursor referința completă a comenzilor
- Combinați `.cursorrules` cu un fișier `CLAUDE.md` pentru compatibilitate maximă cu instrumentele AI
