---
title: Fjern-MCP-server
description: "Forbind claude.ai uden at installere noget på computeren: fjern-MCP-serveren, login, hvad en tilladelse giver adgang til, tokens levetid, regioner og grænser."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: da
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Du forbinder claude.ai eller en lignende AI-app ved at oprette en tilladelse i portalen, give appen URL'en og logge ind. Der skal ikke installeres noget på computeren. Fjern-MCP-serveren lader en agent få adgang til én konfiguration, uden at `rdc` er installeret på agentens maskine. Hver agent forbinder til URL'en for en tilladelse, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Tilladelsen angiver én konfiguration, en udløbstid og et omfang: et flag for skrivebeskyttelse, en liste over tilladte værktøjer samt navnemønstre for maskiner og repositories. Værktøjskald kører på organisationens executor. Den executor, som Rediacc hoster, åbner tilladelsens maskiner og repositories med deres hemmeligheder samt konfigurationens SSH-nøgle og indstillinger i sin arbejdshukommelse. Den kan holde dem åbne mellem kald, indtil tilladelsen ophører ([detaljer](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Forbind en agent

1. Opret en tilladelse til konfigurationen i kontoportalen, og kopiér dens URL.
2. Tilføj URL'en til MCP-klienten.
3. Log ind, når klienten beder om det (OAuth), eller send tilladelsens agent-bearer-token.

Begge former for adgangsoplysninger identificerer tilladelsen. Tilladelsens id i URL'en navngiver den kun.

| Form | Brug | Sendes som |
|---|---|---|
| OAuth-adgangstoken | Interaktive klienter som claude.ai | `Authorization: Bearer <token>` |
| Agent-bearer `rmcp_<grantId>.<secret>` | Agenter uden brugerflade | `Authorization: Bearer` eller `x-api-key` |

Adgangsoplysninger i query-strengen afvises med 400. Et OAuth-token, der mangler, er udløbet eller er udstedt til en anden tilladelse, får 401 med en `WWW-Authenticate`-header, der peger på tilladelsens protected-resource-dokument, så klienten fornyer tokenet eller logger ind igen. En ukendt tilladelse, en forkert hemmelighed og et bearer-token til en anden tilladelse får alle det samme 401 uden forklaring.

## OAuth

Serveren er en OAuth 2.1-autorisationsserver med PKCE (kun S256). Klienter registrerer sig via et Client ID Metadata Document eller dynamisk klientregistrering. Discovery starter på `/.well-known/oauth-authorization-server` og, for hver tilladelse, `/.well-known/oauth-protected-resource/g/<grantId>`.

Klienten sender `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorisationen gennemføres kun for den tilladelse, som ressourcen angiver, og et token virker kun på den tilladelses URL.

| Token | Levetid |
|---|---|
| Adgangstoken | Det korteste af 1 time og den tid, tilladelsen har tilbage |
| Fornyelsestoken | Det korteste af 30 dage og den tid, tilladelsen har tilbage |

Et token lever aldrig længere end sin tilladelse. Fornyelsestokens roteres, og hvis et bruges to gange, tilbagekaldes tilladelsens OAuth-session.

## Omfang

En tilladelse betjener den ene konfiguration, den angiver. Et værktøjskald, der nævner en anden konfiguration, afvises med `REDIACC_GRANT_SCOPE`, før noget kører. En bruger med flere konfigurationer autoriserer én tilladelse pr. konfiguration. Et værktøj uden for listen over tilladte værktøjer, eller et skriveværktøj under en skrivebeskyttet tilladelse, vises ikke i værktøjslisten og afvises, hvis det kaldes.

En agent, der må arbejde på originaler, skal stadig have et ja til hver ændring. Den viser den person, der gav tilladelsen, et link og en kode, og personen godkender præcis den kommando med sin adgangsnøgle. Ændringer på kopier kræver intet ja.

At slette en original kræver mere. En person kan, når tilladelsen gives, sætte hak ved, at agenten må bede om det. Hver gang ser personen så en særskilt side, bekræfter med sin adgangsnøgle og skriver appens navn. Når den slettes, stopper appen med det samme, og maskinen gemmer dens disk i mindst syv dage. Indtil da henter `rdc repo undelete` den tilbage, og `rdc repo up` starter den; siden for dens maskine i portalen viser den under ”Slettet”. Derefter kan kun en sikkerhedskopi bringe den tilbage, hvis der findes en. En tilladelse uden dette hak sletter aldrig en original, og en organisation kan forbyde det for alle sine medlemmer. På en selvhostet server findes dette hak ikke, og ingen forbundet agent sletter en original.

## Regioner

Et tilladelses-id begynder med sin region, for eksempel `eu_`. En anmodning om tilladelsen på en server i en anden region besvares med 421 og den rigtige URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Udløbne tilladelser og grænser

En tilladelse, der er udløbet, tilbagekaldt eller har mistet sin nøgle ved en rotation af konfigurationsnøglen, svarer stadig på `initialize` og værktøjslisten. Hvert værktøjskald returnerer derefter `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` eller `REDIACC_KEY_ROTATED` med en `reauthUrl`, som brugeren åbner for at autorisere igen.

Hver tilladelse tillader 60 kald pr. minut og 5 samtidige kald. Et kald ud over en af grænserne returnerer `REDIACC_RATE_LIMITED` med `retryAfterSeconds`.

## Relateret

- [Opsætning af MCP-serveren](/da/docs/ai-agents-mcp)
- [Værktøjsreference](/da/docs/ai-agents-mcp-tools)
- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
