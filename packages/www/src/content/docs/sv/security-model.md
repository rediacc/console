---
title: Säkerhetsmodell
description: Vem som kan se vad i konfigurationslagringen, hur nycklarna är avgränsade, hur farliga kommandon godkänns och vad som går att återställa.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: sv
sourceHash: "202e6d7d5c694fd0"
---

# Säkerhetsmodell

Den här sidan anger vad konfigurationslagringen skyddar, vilken nyckel som öppnar vad, hur farliga kommandon godkänns och vad som går att återställa. Hur du ställer in den beskrivs i [Konfigurationslagring](/sv/docs/config-storage). Sessioner och tokens beskrivs i [Kontosäkerhet och API](/sv/docs/account-security).

## Regeln

En organisationsnyckel krypterar alla teams konfigurationer, eller en nyckel per team när [isolering mellan team](/sv/docs/config-storage#team-isolation) är påslagen. Servern lagrar bara chiffertext. Den har aldrig någon av dessa nycklar, en medlems upplåsningshemlighet eller en medlems privata nyckel, så den kan inte dekryptera en konfiguration. Den hostade kommandotjänsten öppnar delar av en konfiguration i sitt arbetsminne medan den arbetar. För AI-chatten är det hela konfigurationen, men av nycklarna till AI-leverantörer bara den som används. [Vad den öppnar, och hur länge](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Vem som kan se vad

![Nyckelhierarki](/img/security-key-hierarchy.svg)

![Vem som kan se konfigurationens innehåll](/img/security-who-can-see.svg)

| Angriparen har | Ser konfigurationens innehåll | Varför |
|---|---|---|
| Bara en kopia av databasen | Nej | Konfigurationsdata lagras inte i databasen |
| Databasen och objektlagringen | Nej | Serverns egna lager räcker inte utan en medlems upplåsningsnyckel |
| En helt komprometterad server | Inte från lagrade data | Ingen organisationsnyckel, upplåsningshemlighet eller privat nyckel finns på servern. En server som levererar en ändrad webbapp kan använda nyckeln medan en konfiguration är upplåst ([Vad ingen konstruktion kan stoppa](/sv/docs/security-model-console#what-no-design-can-stop)) |
| En borttagen medlems enhet | Det som redan har hämtats | Nästa nyckelbyte ger dem ingenting |
| En läckt inloggningsuppgift för en agent | Högst en konfiguration, som den användaren | Se [Säkerhetsmodell: agenter och policy](/sv/docs/security-model-agents) |

Servern ser fortfarande metadata (konfigurationernas id, team, versioner, tidsstämplar, storlekar) och kan neka eller fördröja förfrågningar och ta bort konfigurationer. Varje lagrad blob är bunden till sitt lager, sin konfiguration, sitt team och sin version, så servern kan inte byta ut eller redigera en utan att det upptäcks, och CLI:t nekar en version som är äldre än en det redan har sett.

## Nycklarnas omfång

![Nycklarnas omfång](/img/security-key-scope.svg)

- Ett konfigurationslager och en organisationsnyckel per organisation som standard. Team är då åtkomstkontroll på serversidan, inte separata nycklar. Med [isolering mellan team](/sv/docs/config-storage#team-isolation) har varje team ett eget lager och en egen nyckel.
- Varje medlem har en personlig nyckel som ger åtkomst till organisationsnyckeln, och vart och ett av medlemmens sätt att låsa upp, en upplåsningsnyckel eller återställningskoden, öppnar den.
- Varje konfiguration har en egen innehållsnyckel, så en behörighet för en konfiguration öppnar ingen annan.
- En maskinhemlighet registrerar en skärmlös maskin och agerar som den medlem som skapade den.

## Godkännanden och passkeys

Varje farligt kommando kräver ett tryck med en godkännandenyckel, och organisationen kan tillåta tidsbegränsade undantag. Roller och lägen beskrivs i [Säkerhetsmodell: godkännanden, nyckelbyte och återställning](/sv/docs/security-model-approvals). Varje medlem sparar återställningskoden och en andra upplåsningsnyckel.

## Policy

En organisationspolicy, avgränsad av en teampolicy, är taket för vad en agent får göra. Den lagras krypterad, så servern kan inte läsa den. Bara ägare och administratörer (och teamadministratörer för sitt team) skriver den, med 2FA, en förstärkt session och ett godkännande. Detaljer finns i [Säkerhetsmodell: agenter och policy](/sv/docs/security-model-agents#policy).

## Agenter och fjärr-MCP

En fjärr-URL för MCP anger en behörighet och bär ingen nyckel. Inloggningsuppgiften skickas i en header, och en inloggningsuppgift i URL:en avvisas. En behörighet går ut efter 7 dagar som standard. En läckt inloggningsuppgift agerar som den användaren på den enda konfigurationen tills behörigheten går ut eller återkallas. Detaljer finns i [Säkerhetsmodell: agenter och policy](/sv/docs/security-model-agents#agents-and-remote-mcp).

## Nyckelbyte

Ett byte av organisationsnyckeln krypterar om alla konfigurationer, och borttagna medlemmar får ingenting ([detaljer](/sv/docs/security-model-approvals#key-change)).

## Vad som går att återställa

En förlorad enhet eller förlorade upplåsningsnycklar går att återställa med den andra upplåsningsnyckeln eller återställningskitet. En medlem som förlorar allt läggs till igen av en ägare eller administratör. Om den sista nyckelinnehavaren förlorar allt går ingenting att återställa. Se [återställning](/sv/docs/security-model-approvals#what-is-recoverable).

## Relaterat

- [Säkerhetsmodell: agenter och policy](/sv/docs/security-model-agents)
- [Säkerhetsmodell: godkännanden, nyckelbyte och återställning](/sv/docs/security-model-approvals)
- [Säkerhetsmodell: konsol, maskiner och webbläsare](/sv/docs/security-model-console)
- [Konfigurationslagring](/sv/docs/config-storage)
- [Kontosäkerhet och API](/sv/docs/account-security)
