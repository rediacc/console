---
title: Agentiska arbetsflöden
description: Fynd, teamets barnvakt, automatiserade chattar, stacketiketter och Lämna återkoppling i Rediaccs webbportal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: sv
sourceHash: "65ce84b8bfcd76de"
---

Agentiska arbetsflöden gör problem på ett teams maskiner till arbete som teamet kan se och åtgärda. Varje problem som kontrollerna hittar, till exempel en stoppad container eller en försenad säkerhetskopia, öppnar en gemensam chatt. Ett säkerhetsmeddelande öppnar i stället ett ärende, och dess chatt startar när en medlem väljer **Rätta med AI**. Kontrollerna som hittar problem är deterministiska och anropar ingen modell. En modell körs först när en person har klickat.

## Fynd

Varje problem är ett fynd med en källa (säkerhetsmeddelande, hälsa, säkerhetskopia, forensik eller återkoppling), en kod, en allvarlighetsgrad (info, varning, fel eller kritisk) och ett objekt. Ett fynd är öppet, under åtgärd, åtgärdat, uppskjutet eller avfärdat. När ett fynd försvinner markeras dess chatt som löst och behålls.

Varje kod hör till en åtgärdsklass som begränsar agentens självständighet:

- **Auto-safe.** Reparationer med låg risk, till exempel att starta om en container eller rensa bort oanvända avbildningar. De körs när en teammedlem är närvarande och inom ett [obevakat fönster](/sv/docs/agentic-operations-unattended).
- **Auto-with-backup.** Körs bara efter en lyckad ögonblicksbild och efter att en person har svarat på frågekortet.
- **Operator-only.** Chatten skriver ut det exakta kommandot och kör det aldrig.

Åtgärder för säkerhetsmeddelanden är aldrig automatiska ([Säkerhetsmeddelanden](/sv/docs/security-advisories)).

Servern lagrar bara koder, allvarlighetsgrader, tillstånd och hashade objekt. Namn på repositoryn, containernamn och loggrader finns kvar i den krypterade chattens innehåll, som bara kan läsas när konfigurationen är upplåst. Ett misslyckande med en säkerhetskopia kommer in som en orsakskod, och dess fritextdetaljer krypteras på maskinen.

## Slå på teamets barnvakt

1. En teamadministratör öppnar teamets inställningar.
2. Ställ in kontrollintervallet: av (standard), 15 minuter, 30 minuter, 1 timme eller 4 timmar.

Kontrollerna körs i webbläsaren hos en teammedlem som har konsolen öppen och upplåst, och inget körs utan en sådan medlem. Med ett intervall på 1 timme öppnar en container som stoppade kl. 09.10 en chatt senast kl. 10.10. Bara en upplåst session åt gången kör kontroller.

## Automatiserade chattar

Varje nytt eller ändrat öppet fynd öppnar eller uppdaterar en chatt, som börjar med deterministisk text, till exempel containern, slutkoden och de sista loggraderna. Automatiserade chattar delas med teamet och listas i avsnittet **Automatiserat** i chatthistoriken, ovanför Fästa.

Ett svar är det samtyckesklick som startar modellen hos den AI-leverantör som används. För en auto-safe-åtgärd visar **Åtgärda** hela teamet att fyndet är under åtgärd och öppnar dess chatt. Assistenten frågar medlemmen före vissa steg, och andra steg kan köras utan fråga ([Assistentchatt](/sv/docs/ai-console#assistant-chat)).

## Stacketiketter

Stacketiketter namnger de komponenter som ett repository kör, till exempel nginx, postgres eller php. De styr säkerhetsvarningar till rätt team. De lagras okrypterade och kommer från en fast lista med komponenter.

1. Välj **Föreslå etiketter** på ett repository. Ett kort samtal med en agent läser compose-filerna, avbildningarna och de processer som körs. En etikett kräver en process som körs, ett avbildningslager eller ett installerat paket som belägg, och varje etikett visar en rad av belägget.
2. Godkänn, redigera eller avvisa varje etikett. Inget sparas innan dess.
3. Eller lägg till och ta bort komponenter i listan för hand, utan agenten.

## Lämna återkoppling

**Lämna återkoppling** finns i plusmenyn i skrivfältet. Efter en krasch i exekveraren, en misslyckad omgång eller ett sidfel visar chatten också ett kort som erbjuder det, och inget modellanrop sker förrän du klickar på kortet. Agenten ställer några frågor och skriver sedan ett utkast till en rapport där känsliga uppgifter har rensats bort. Inget skickas förrän utkastet har godkänts.

En rad under chattfältet lyder ”Rediacc använder AI och kan göra fel.” och länkar till den här sidan.

## Relaterat

- [Obevakat fönster och maskinnyckel](/sv/docs/agentic-operations-unattended)
- [Säkerhetsmeddelanden](/sv/docs/security-advisories)
- [AI i webbportalen](/sv/docs/ai-console)
