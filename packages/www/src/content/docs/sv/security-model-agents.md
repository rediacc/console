---
title: "Säkerhetsmodell: agenter och policy"
description: "Vad en agentbehörighet och en fjärr-URL för MCP kan nå, hur länge de gäller och hur organisationens och teamets policy begränsar dem."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: sv
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Säkerhetsmodell: agenter och policy

En AI-agent ansluter till Rediacc via en fjärr-URL för MCP. Den här sidan anger vad URL:en kan nå och vilken policy som begränsar den. Den bredare modellen finns i [Säkerhetsmodell](/sv/docs/security-model).

## Agenter och fjärr-MCP

![Flöde för fjärr-MCP](/img/security-remote-mcp-flow.svg)

En agentbehörighet är nyckelinnehavaren bakom en fjärr-URL för MCP. Den öppnar en konfiguration, eller bara de maskiner och repositoryn som behörigheten anger. En behörighet som anger maskiner men inga repositoryn når de repositoryn som finns på de maskinerna. Den har aldrig organisationsnyckeln. En agent kan läsa högst det som personen bakom den kan läsa. Den hostade kommandotjänsten kan behålla de öppnade delarna i sitt arbetsminne mellan anropen tills behörigheten upphör ([detaljer](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Livslängd.** En URL gäller i 7 dagar som standard och högst 30 dagar, sedan går den ut eller återkallas. En klient med en utgången behörighet får auktorisera sig på nytt.
- **Omfattning.** En behörighet når en konfiguration i en region (eu, us eller asia). En URL som visas upp för en annan region nekas, med rätt region angiven, och vidarebefordras aldrig. Installationer i egen drift är en enda region.
- **Godkännande.** En agent agerar bara där både en människas medgivande (opt-in) och policyns tak tillåter det. Vissa steg väntar på en persons godkännande, och andra steg kan köras utan fråga.
- **Gränser.** En agent kan inte redigera policyn, läsa värden på hemligheter eller vidga sin egen behörighet.
- **Skadeomfång.** URL:en ensam öppnar ingenting. En läckt inloggningsuppgift agerar som den användaren på sin enda konfiguration tills behörigheten går ut eller återkallas. Återkalla den från kontoportalen.

Verktygsutdata når den modelleverantör som användaren ansluter, och den väljs inte av Rediacc. Se [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety).

### Egen drift

Installationer i egen drift har ingen hostad komponent i kedjan. Åtkomst till värden ersätter gränsen mot den hostade tjänsten, och verktygsanrop körs på kundens egen kommandotjänst.

## Policy

![Policyns tak](/img/security-policy-ceiling.svg)

En agent agerar bara där människans medgivande (opt-in), organisationens policy och teamets policy alla tillåter det.

Policyn är en separat förseglad post. Servern kan inte läsa den, och en post som spelas upp igen eller byts ut klarar inte integritetskontrollen.

- **Vem som skriver den.** Bara en ägare eller administratör för organisationen skriver organisationens policy. En teamadministratör, ägare eller administratör skriver teamets policy.
- **Hur.** En skrivning kräver 2FA, en förstärkt session och ett godkännande.
- **Vem som läser den.** Varje medlem och varje kommandotjänst som betjänar dem.
- **Lås.** En inställning som organisationen låser ignoreras i en teampolicy.
- **Ingen policy.** En konfiguration utan policypost använder en standardregel per roll: ägare och administratörer får agera, medlemmar får inte. Via kommandotjänsten ändrar till och med en ägare eller administratör en originalapp bara med en passkey för just det steget. Den efterfrågas i webbkonsolen, även på assistentens kort, och `rdc --proxy` skriver ut en länk till godkännandesidan. En ansluten AI ändrar inget original.

## Relaterat

- [Säkerhetsmodell](/sv/docs/security-model)
- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
- [Säkerhetsmodell: konsol, maskiner och webbläsare](/sv/docs/security-model-console)
