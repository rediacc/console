---
title: MCP-server instellen
description: Verbind AI-agents met Rediacc-infrastructuur via de Model Context Protocol-server (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: nl
sourceHash: "ecf6d46229043e2b"
---

Met het Model Context Protocol (MCP) kan een AI-agent `rdc`-bewerkingen als tools aanroepen in plaats van shellopdrachten te typen. Rediacc biedt twee MCP-servers uit één toolregister: een lokale server die op de machine van de gebruiker draait, en een externe server die één machtiging per agent bedient.

| Server | Transport | Start met | Tools |
|---|---|---|---|
| Lokaal | stdio | `rdc mcp serve`, gestart door de agent | Elke tool |
| Extern | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Alle behalve de [tools die alleen lokaal werken](/nl/docs/ai-agents-mcp-tools#local-only-tools) |

Voor de lokale server moet `rdc` geïnstalleerd zijn en geconfigureerd met ten minste één machine. Voor de externe server is een machtiging op een configuratie nodig.

## Lokale server

`rdc mcp serve` start een MCP-server via stdio. De agent start deze als subproces, en elke toolaanroep voert de bijbehorende `rdc`-opdracht uit met de bestaande configuratie en SSH-sleutels. Tussen de aanroepen wordt niets bewaard.

### Claude Code

1. Voeg de server toe aan de `.mcp.json` van het project:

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

2. Voeg `"--config", "production"` toe aan `args` om een benoemde configuratie te gebruiken.
3. Start Claude Code opnieuw, zodat de server wordt geladen.

### Cursor

1. Open Settings, dan MCP Servers, dan Add Server.
2. Stel de naam in op `rdc`, de opdracht op `rdc mcp serve` en het transport op stdio.

### Opties

| Optie | Standaard | Beschrijving |
|--------|---------|-------------|
| `--config <name>` | Standaardconfiguratie | Benoemde configuratie voor elke opdracht |
| `--timeout <ms>` | `120000` | Time-out van een opdracht in milliseconden |

Een opdracht die langer duurt dan haar tijdvenster geeft een verwijzing naar de taak terug. De agent volgt de taak met `job_wait` en `job_logs` tot die klaar is.

## Externe server

Per regio draait één MCP-server. Elke agent verbindt met de URL van één machtiging, die een configuratie, een vervaldatum en een bereik vastlegt: een alleen-lezen-instelling, een lijst van toegestane tools en naampatronen voor machines en repository's. Interactieve clients zoals claude.ai loggen in met OAuth, en agents zonder interface sturen een bearer token van de agent mee. Inloggegevens, levensduur van tokens, regio's en snelheidslimieten staan in [Externe MCP-server](/nl/docs/ai-agents-mcp-remote).

## Tools

De [toolreferentie](/nl/docs/ai-agents-mcp-tools) noemt elke tool met zijn beschrijving en of hij destructief is, en geeft voorbeeldgesprekken.

Als een agent verbinding maakt, stuurt de server een korte inleiding: wat een origineel en een fork zijn, wat deze verbinding mag en wat te doen na een weigering. De tool `help` doorzoekt alle `rdc`-opdrachten en de Engelse documentatie. Het antwoord bevat de precieze opdrachtregel, de tool die hem uitvoert als die er is, en de documentatiepagina. Elke verbinding heeft deze tool, en hij wijzigt niets.

Sommige AI-apps laden alle tools van een server tegelijk. Kies voor die apps **De 20 belangrijkste tools invullen** bij het aanmaken van de machtiging. Apps die tools opzoeken wanneer ze die nodig hebben, werken het best met de volledige lijst.

Een geweigerde aanroep zegt wat er ontbreekt en noemt de opdracht of de pagina als een mens iets kan doen.

## Veiligheid

Grand-repository's (de originelen) blijven gesloten voor een agent, tenzij een mens dit toestaat voordat de agent start, en alleen waar het beleid van de organisatie dat toelaat. Voor forks is geen toestemming nodig.

1. Exporteer de toestemming in de terminal voordat u de agent start die de server host:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Start de agent vanuit diezelfde terminal.

Een variabele die de agent tijdens de sessie zelf instelt, telt niet. Geheimen per repository kunnen als digest worden gelezen, maar nooit via MCP worden geschreven: de agent geeft de opdracht uit het veld `next.options[].run` van de fout door aan de mens. Zie [Veiligheid van AI-agents](/nl/docs/ai-agents-safety) en [Repositorygeheimen](/nl/docs/repositories-secrets).

Tekst die een agent leest, zoals een bestand of een log, kan een opdracht bevatten die iemand anders heeft geschreven. In een fork kan de agent die uitvoeren zonder dat een mens iets wordt gevraagd, en een fork bevat een kopie van de gegevens van het origineel. Gebruik voor een agent die bestanden uit een onbetrouwbare bron leest de externe server met een alleen-lezenmachtiging. Die weigert elke wijziging, en de agent kan geen eigen opdracht uitvoeren in een repository. De eigen gezondheidscontrole van de repository kan hij wel starten.

## Gerelateerd

- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
- [Claude Code instellen](/nl/docs/ai-agents-claude-code)
- [Referentie voor JSON-uitvoer](/nl/docs/ai-agents-json-output)
