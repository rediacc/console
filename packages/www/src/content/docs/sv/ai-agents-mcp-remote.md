---
title: Fjärr-MCP-server
description: "Anslut claude.ai utan att installera något på datorn: fjärr-MCP-servern, inloggningen, vad en behörighet tillåter, tokens giltighetstid, regioner och gränser."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: sv
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Anslut claude.ai eller en liknande AI-app så här: skapa en behörighet i portalen, ge appen dess URL och logga in. Du behöver inte installera något på datorn. Med fjärr-MCP-servern kan en agent nå en konfiguration utan att `rdc` är installerat på agentens maskin. Varje agent ansluter till URL:en för en behörighet, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Behörigheten anger en konfiguration, en utgångstid och en omfattning: en skrivskyddsflagga, en lista över tillåtna verktyg och namnmönster för maskiner och repositoryn. Verktygsanrop körs på organisationens exekverare. Den exekverare som Rediacc hostar öppnar behörighetens maskiner och repositoryn med deras hemligheter, och konfigurationens SSH-nyckel och inställningar, i sitt arbetsminne. Den kan hålla dem öppna mellan anropen tills behörigheten upphör ([detaljer](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Anslut en agent

1. Skapa en behörighet för konfigurationen i kontoportalen och kopiera dess URL.
2. Lägg till URL:en i MCP-klienten.
3. Logga in när klienten ber om det (OAuth), eller skicka behörighetens bearer-token för agenter.

Båda formerna av inloggningsuppgift identifierar behörigheten. Behörighetens ID i URL:en namnger den bara.

| Form | Användning | Skickas som |
|---|---|---|
| OAuth-åtkomsttoken | Interaktiva klienter som claude.ai | `Authorization: Bearer <token>` |
| Bearer för agenter `rmcp_<grantId>.<secret>` | Agenter utan gränssnitt | `Authorization: Bearer` eller `x-api-key` |

En inloggningsuppgift i frågesträngen nekas med 400. En OAuth-token som saknas, har gått ut eller har utfärdats för en annan behörighet får 401 med headern `WWW-Authenticate`, som pekar på behörighetens dokument för skyddad resurs, så att klienten förnyar tokenen eller loggar in igen. En okänd behörighet, en felaktig hemlighet och en bearer för en annan behörighet får alla samma 401 utan detaljer.

## OAuth

Servern är en OAuth 2.1-auktorisationsserver med PKCE (endast S256). Klienter registrerar sig med ett Client ID Metadata Document eller dynamisk klientregistrering. Identifieringen av servern (discovery) börjar på `/.well-known/oauth-authorization-server` och, per behörighet, på `/.well-known/oauth-protected-resource/g/<grantId>`.

Klienten skickar `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Auktoriseringen slutförs bara för den behörighet som resursen anger, och en token fungerar bara på den behörighetens URL.

| Token | Giltighetstid |
|---|---|
| Åtkomsttoken | Det kortaste av 1 timme och tiden som återstår på behörigheten |
| Förnyelsetoken | Det kortaste av 30 dagar och tiden som återstår på behörigheten |

En token gäller aldrig längre än sin behörighet. Förnyelsetokens roteras, och om en visas upp två gånger återkallas behörighetens OAuth-session.

## Omfattning

En behörighet gäller den enda konfiguration den anger. Ett verktygsanrop som anger en annan konfiguration nekas med `REDIACC_GRANT_SCOPE` innan något körs. En användare med flera konfigurationer auktoriserar en behörighet per konfiguration. Ett verktyg utanför listan över tillåtna verktyg, eller ett skrivverktyg under en skrivskyddad behörighet, finns inte i verktygslistan och nekas om det anropas.

En agent som får arbeta med original behöver ändå ett ja för varje ändring. Den visar personen som gav behörigheten en länk och en kod, och personen godkänner exakt det kommandot med sin passkey. Ändringar i kopior kräver inget ja.

Att ta bort ett original kräver mer. En person kan, när behörigheten ges, kryssa i att agenten får be om det. Varje gång ser personen då en egen sida, bekräftar med sin passkey och skriver appens namn. När den tas bort stoppas appen direkt, och maskinen sparar dess disk i minst sju dagar. Fram till dess hämtar `rdc repo undelete` tillbaka den och `rdc repo up` startar den; sidan för dess maskin i portalen visar den under ”Borttagna”. Därefter kan bara en säkerhetskopia få tillbaka den, om det finns någon. En behörighet utan den kryssrutan tar aldrig bort ett original, och en organisation kan förbjuda det för alla sina medlemmar. På en egenhostad server finns inte den kryssrutan, och ingen ansluten agent tar bort ett original.

## Regioner

Ett behörighets-ID börjar med sin region, till exempel `eu_`. En förfrågan om behörigheten på en server i en annan region besvaras med 421 och rätt URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Utgångna behörigheter och gränser

En behörighet som har gått ut, återkallats eller förlorat sin nyckel vid en rotation av konfigurationsnyckeln besvarar fortfarande `initialize` och verktygslistan. Varje verktygsanrop returnerar däremot `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` eller `REDIACC_KEY_ROTATED` med en `reauthUrl` som användaren öppnar för att auktorisera på nytt.

Varje behörighet tillåter 60 anrop per minut och 5 samtidiga anrop. Ett anrop över någon av gränserna returnerar `REDIACC_RATE_LIMITED` med `retryAfterSeconds`.

## Relaterat

- [Konfigurera MCP-servern](/sv/docs/ai-agents-mcp)
- [Verktygsreferens](/sv/docs/ai-agents-mcp-tools)
- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
