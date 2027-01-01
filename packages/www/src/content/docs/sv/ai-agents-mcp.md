---
title: Konfigurera MCP-servern
description: Anslut AI-agenter till Rediacc-infrastruktur med servern för Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: sv
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) låter en AI-agent anropa `rdc`-åtgärder som verktyg i stället för att skriva skalkommandon. Rediacc erbjuder två MCP-servrar som bygger på samma verktygsregister: en lokal server som körs på användarens maskin och en fjärrserver som betjänar en behörighet per agent.

| Server | Transport | Startar med | Verktyg |
|---|---|---|---|
| Lokal | stdio | `rdc mcp serve`, startas av agenten | Alla verktyg |
| Fjärr | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Alla utom [de rent lokala verktygen](/sv/docs/ai-agents-mcp-tools#local-only-tools) |

Den lokala servern kräver att `rdc` är installerat och konfigurerat med minst en maskin. Fjärrservern kräver en behörighet på en konfiguration.

## Lokal server

`rdc mcp serve` startar en MCP-server över stdio. Agenten startar den som en underprocess, och varje verktygsanrop kör motsvarande `rdc`-kommando med den befintliga konfigurationen och SSH-nycklarna. Ingenting sparas mellan anropen.

### Claude Code

1. Lägg till servern i projektets `.mcp.json`:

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

2. Om du vill använda en namngiven konfiguration lägger du till `"--config", "production"` i `args`.
3. Starta om Claude Code så att servern läses in.

### Cursor

1. Öppna Settings, sedan MCP Servers och sedan Add Server.
2. Ange namnet `rdc`, kommandot `rdc mcp serve` och transporten stdio.

### Alternativ

| Alternativ | Standard | Beskrivning |
|--------|---------|-------------|
| `--config <name>` | Standardkonfigurationen | Namngiven konfiguration för alla kommandon |
| `--timeout <ms>` | `120000` | Tidsgräns för kommandon i millisekunder |

Ett kommando som tar längre tid än så returnerar en referens till jobbet. Agenten följer jobbet med `job_wait` och `job_logs` tills det är klart.

## Fjärrserver

En MCP-server körs per region. Varje agent ansluter till URL:en för en behörighet, som anger en konfiguration, en giltighetstid och en omfattning: en skrivskyddsflagga, en lista över tillåtna verktyg och mönster för namn på maskiner och repositoryn. Interaktiva klienter som claude.ai loggar in med OAuth, och agenter utan gränssnitt skickar en bearer-token för agenter. Inloggningsuppgifter, livslängd för tokens, regioner och hastighetsgränser beskrivs i [Fjärr-MCP-server](/sv/docs/ai-agents-mcp-remote).

## Verktyg

[Verktygsreferensen](/sv/docs/ai-agents-mcp-tools) listar alla verktyg med en beskrivning och uppgift om de kan förstöra data. Där finns också exempel på konversationer.

När en agent ansluter skickar servern en kort introduktion: vad ett original och en fork är, vad den här anslutningen får göra och vad som ska göras efter ett nekande. Verktyget `help` söker i alla `rdc`-kommandon och i den engelska dokumentationen. Det svarar med den exakta kommandoraden, verktyget som kör den om det finns ett, och dokumentationssidan. Varje anslutning har det, och det ändrar ingenting.

Vissa AI-appar laddar en servers alla verktyg på en gång. Välj **Fyll i de 20 viktigaste verktygen** för dem när du skapar behörigheten. Appar som letar upp verktyg när de behöver dem fungerar bäst med hela listan.

Ett anrop som nekas säger vad som saknas och anger kommandot eller sidan om en människa kan göra något.

## Säkerhet

Grand-repositoryn (originalen) är stängda för en agent om inte en människa uttryckligen tillåter det innan agenten startar, och bara där organisationens policy tillåter det. Forkar kräver inget sådant tillstånd.

1. Exportera tillståndet i terminalen innan du startar agenten som ska köra servern:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Starta agenten från samma terminal.

En variabel som agenten sätter under sessionen räknas inte. Hemligheter för ett repository kan läsas som digest men aldrig skrivas via MCP: agenten skickar vidare kommandot i fältet `next.options[].run` i felmeddelandet till människan. Se [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety) och [Hemligheter för repositoryn](/sv/docs/repositories-secrets).

Text som en agent läser, till exempel en fil eller en logg, kan innehålla en instruktion som någon annan har skrivit. I en fork kan agenten följa den utan att en människa tillfrågas, och en fork innehåller en kopia av originalets data. Använd fjärrservern med en skrivskyddad behörighet för en agent som läser filer från en källa du inte litar på. Den nekar varje ändring, och agenten kan inte köra ett eget kommando i ett repository. Den kan starta repositoryts egen hälsokontroll.

## Relaterat

- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
- [Konfigurationsguide för Claude Code](/sv/docs/ai-agents-claude-code)
- [Referens för JSON-utdata](/sv/docs/ai-agents-json-output)
