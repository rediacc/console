---
title: Externe MCP-server
description: "Verbind claude.ai zonder iets op de computer te installeren: de externe MCP-server, inloggen, wat een machtiging toestaat, levensduur van tokens, regio's en limieten."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: nl
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Om claude.ai of een vergelijkbare AI-app te verbinden, maakt u in het portal een machtiging, geeft u de app de URL ervan en logt u in. Op de computer hoeft u niets te installeren. Met de externe MCP-server bereikt een agent één configuratie zonder dat `rdc` op de machine van de agent is geïnstalleerd. Elke agent maakt verbinding met de URL van een machtiging, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. De machtiging noemt één configuratie, een vervaldatum en een bereik: een alleen-lezenvlag, een lijst met toegestane tools en naampatronen voor machines en repository's. Tool-aanroepen worden uitgevoerd op de executor van de organisatie. De executor die Rediacc host, opent in zijn werkgeheugen de machines en repository's van de machtiging met hun geheimen, en de SSH-sleutel en de instellingen van de configuratie. Hij kan ze tussen aanroepen geopend houden totdat de machtiging eindigt ([details](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Een agent verbinden

1. Maak in het accountportaal een machtiging voor de configuratie en kopieer de URL.
2. Voeg de URL toe aan de MCP-client.
3. Log in wanneer de client daarom vraagt (OAuth), of stuur het bearer-token van de agent voor de machtiging mee.

Beide vormen van inloggegevens identificeren de machtiging. Het id van de machtiging in de URL wijst de machtiging alleen aan.

| Vorm | Gebruik | Verzonden als |
|---|---|---|
| OAuth-toegangstoken | Interactieve clients zoals claude.ai | `Authorization: Bearer <token>` |
| Bearer van de agent `rmcp_<grantId>.<secret>` | Agents zonder gebruikersinterface | `Authorization: Bearer` of `x-api-key` |

Inloggegevens in de querystring worden geweigerd met 400. Een OAuth-token dat ontbreekt, is verlopen of voor een andere machtiging is uitgegeven, krijgt 401 met een `WWW-Authenticate`-header die verwijst naar het protected-resource-document van de machtiging. Zo vernieuwt de client het token of logt hij opnieuw in. Een onbekende machtiging, een verkeerd geheim en een bearer voor een andere machtiging krijgen allemaal dezelfde kale 401.

## OAuth

De server is een OAuth 2.1-autorisatieserver met PKCE (alleen S256). Clients registreren zich via een Client ID Metadata Document of via dynamische clientregistratie. Discovery begint bij `/.well-known/oauth-authorization-server` en, per machtiging, bij `/.well-known/oauth-protected-resource/g/<grantId>`.

De client verstuurt `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. De autorisatie wordt alleen voltooid voor de machtiging die de resource noemt, en een token werkt alleen op de URL van die machtiging.

| Token | Levensduur |
|---|---|
| Toegangstoken | De kortste van 1 uur en de resterende tijd van de machtiging |
| Vernieuwingstoken | De kortste van 30 dagen en de resterende tijd van de machtiging |

Een token is nooit langer geldig dan zijn machtiging. Vernieuwingstokens roteren, en als een token twee keer wordt aangeboden, wordt de OAuth-sessie van de machtiging ingetrokken.

## Bereik

Een machtiging geldt voor de ene configuratie die erin wordt genoemd. Een tool-aanroep die een andere configuratie noemt, wordt met `REDIACC_GRANT_SCOPE` geweigerd voordat er iets wordt uitgevoerd. Een gebruiker met meerdere configuraties autoriseert één machtiging per configuratie. Een tool buiten de toegestane lijst, of een schrijftool onder een alleen-lezenmachtiging, staat niet in de toollijst en wordt bij aanroepen geweigerd.

Een agent die aan originelen mag werken, heeft toch voor elke wijziging een ja nodig. Hij toont de persoon die de machtiging heeft gegeven een link en een code, en die keurt precies die opdracht goed met zijn passkey. Voor wijzigingen aan kopieën is geen ja nodig.

Een origineel verwijderen vraagt meer. Bij het geven van de machtiging kan een persoon aanvinken dat de agent daarom mag vragen. Elke keer ziet die persoon dan een aparte pagina, bevestigt met zijn passkey en typt de naam van de app. Bij het verwijderen stopt de app meteen, en de machine bewaart haar schijf minstens zeven dagen. Tot dan haalt `rdc repo undelete` haar terug en start `rdc repo up` haar; de pagina van haar machine in het portaal toont haar onder “Verwijderd”. Daarna kan alleen een back-up haar nog terugbrengen, als die er is. Een machtiging zonder dat vinkje verwijdert nooit een origineel, en een organisatie kan het voor al haar leden verbieden. Op een zelfgehoste server is dit vinkje er niet, en geen enkele verbonden agent verwijdert een origineel.

## Regio's

Het id van een machtiging begint met de regio, zoals `eu_`. Een verzoek voor de machtiging op de server van een andere regio wordt beantwoord met 421 en de juiste URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Verlopen machtigingen en limieten

Een machtiging die is verlopen, is ingetrokken of haar sleutel is kwijtgeraakt door een rotatie van de configuratiesleutel, beantwoordt nog steeds `initialize` en de toollijst. Elke tool-aanroep geeft dan `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` of `REDIACC_KEY_ROTATED` terug met een `reauthUrl` die de gebruiker opent om opnieuw te autoriseren.

Elke machtiging staat 60 aanroepen per minuut en 5 gelijktijdige aanroepen toe. Een aanroep boven een van beide limieten geeft `REDIACC_RATE_LIMITED` terug met `retryAfterSeconds`.

## Gerelateerd

- [MCP-server instellen](/nl/docs/ai-agents-mcp)
- [Toolreferentie](/nl/docs/ai-agents-mcp-tools)
- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
