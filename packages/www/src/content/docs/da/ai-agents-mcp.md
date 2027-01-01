---
title: Opsætning af MCP-serveren
description: Forbind AI-agenter til Rediacc-infrastruktur med en Model Context Protocol-server (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: da
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) lader en AI-agent kalde `rdc`-handlinger som værktøjer i stedet for at skrive kommandoer i en shell. Rediacc har to MCP-servere, der bygger på det samme værktøjsregister: en lokal server, der kører på brugerens egen maskine, og en fjernserver, der betjener én agenttilladelse pr. agent.

| Server | Transport | Startes med | Værktøjer |
|---|---|---|---|
| Lokal | stdio | `rdc mcp serve`, startet af agenten | Alle værktøjer |
| Fjern | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Alle undtagen [de rent lokale værktøjer](/da/docs/ai-agents-mcp-tools#local-only-tools) |

Den lokale server kræver, at `rdc` er installeret og konfigureret med mindst én maskine. Fjernserveren kræver en agenttilladelse på en konfiguration.

## Lokal server

`rdc mcp serve` starter en MCP-server over stdio. Agenten starter den som en underproces, og hvert værktøjskald kører den tilsvarende `rdc`-kommando med den eksisterende konfiguration og de eksisterende SSH-nøgler. Intet gemmes mellem kaldene.

### Claude Code

1. Tilføj serveren til projektets `.mcp.json`:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Vil du bruge en navngiven konfiguration, skal du føje `"--config", "production"` til `args`.
3. Genstart Claude Code, så serveren indlæses.

### Cursor

1. Åbn Settings, derefter MCP Servers og så Add Server.
2. Angiv navnet `rdc`, kommandoen `rdc mcp serve` og transporten stdio.

### Indstillinger

| Indstilling | Standard | Beskrivelse |
|--------|---------|-------------|
| `--config <name>` | Standardkonfigurationen | Navngiven konfiguration til alle kommandoer |
| `--timeout <ms>` | `120000` | Tidsgrænse for kommandoer i millisekunder |

Kører en kommando længere end tidsgrænsen, returnerer den en jobreference. Agenten følger jobbet med `job_wait` og `job_logs`, indtil det er færdigt.

## Fjernserver

Der kører én MCP-server pr. region. Hver agent forbinder til URL'en for én agenttilladelse, som angiver en konfiguration, et udløbstidspunkt og et omfang: et skrivebeskyttelsesflag, en liste over tilladte værktøjer og mønstre for navne på maskiner og repositories. Interaktive klienter som claude.ai logger ind med OAuth, og agenter uden brugerflade sender et agent-bearer-token. Adgangsoplysninger, tokenernes levetid, regioner og hastighedsgrænser er beskrevet i [Fjern-MCP-server](/da/docs/ai-agents-mcp-remote).

## Værktøjer

[Værktøjsreferencen](/da/docs/ai-agents-mcp-tools) viser alle værktøjer med en beskrivelse, angiver, om de er destruktive, og har eksempler på samtaler.

Når en agent opretter forbindelse, sender serveren en kort introduktion: hvad en original og en fork er, hvad denne forbindelse må, og hvad der skal gøres efter en afvisning. Værktøjet `help` søger i alle `rdc`-kommandoer og i den engelske dokumentation. Det svarer med den nøjagtige kommandolinje, det værktøj, der kører den, hvis der er et, og dokumentationssiden. Alle forbindelser har det, og det ændrer intet.

Nogle AI-apps indlæser alle en servers værktøjer på én gang. Vælg **Indsæt de 20 vigtigste værktøjer** til dem, når du opretter tilladelsen. Apps, der slår værktøjer op, når de har brug for dem, fungerer bedst med hele listen.

Et afvist kald siger, hvad der mangler, og hvis et menneske kan gøre noget, nævner det kommandoen eller siden.

## Sikkerhed

Grand-repositories (originalerne) er lukket for en agent, medmindre et menneske giver tilladelse, før agenten starter, og kun hvor organisationens politik tillader det. Forks kræver ingen tilladelse.

1. Eksportér tilladelsen i terminalen, før du starter den agent, der kører serveren:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Start agenten fra den samme terminal.

En variabel, som agenten selv sætter midt i en session, tæller ikke. Hemmeligheder pr. repository kan læses som digests, men aldrig skrives gennem MCP: Agenten giver kommandoen fra fejlens felt `next.options[].run` videre til mennesket. Se [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety) og [Hemmeligheder i repositories](/da/docs/repositories-secrets).

Tekst, som en agent læser, f.eks. en fil eller en log, kan indeholde en instruks, som en anden har skrevet. I en fork kan agenten følge den, uden at et menneske bliver spurgt, og en fork indeholder en kopi af originalens data. Brug fjernserveren med en skrivebeskyttet tilladelse til en agent, der læser filer fra en kilde, du ikke har tillid til. Den afviser enhver ændring, og agenten kan ikke køre sin egen kommando i et repository. Den kan starte repositoryets eget sundhedstjek.

## Relateret

- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
- [Opsætning af Claude Code](/da/docs/ai-agents-claude-code)
- [Reference for JSON-output](/da/docs/ai-agents-json-output)
