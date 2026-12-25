---
title: "Kontrollpunkter och historik"
description: "Vad en kontrollpunkt sparar, hur du läser historik och ändringar, hur du går tillbaka på en ny kopia och vad varje kontrollpunkt kostar i din plan."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: sv
sourceHash: "895d77c23b59d58b"
---

# Kontrollpunkter och historik

En **kontrollpunkt** är ett sparat tillstånd för ett helt repository: applikationen, dess databas och dess filer tillsammans. `rdc repo commit` tar en på ett ögonblick oavsett repositoryts storlek, eftersom en kontrollpunkt delar alla oförändrade data med arbetskopian. Kontrollpunkter ger en operatör, eller en AI-agent som arbetar åt en operatör, en historik att läsa, ett sätt att se vad som har ändrats och ett säkert sätt att gå tillbaka.

## Vad en kontrollpunkt är

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Arbetskopian måste vara monterad, och den kan vara igång. Kontrollpunkten registrerar ett meddelande, en författare, tidpunkten och sin föregående kontrollpunkt, så kontrollpunkterna bildar en historik. Arbetskopian fortsätter oförändrad. Kommandot skriver ut kontrollpunktens GUID och noterar i den lokala konfigurationen var kontrollpunkten finns.

En kontrollpunkt är skrivskyddad. Den kan inte monteras eller startas, och inget kan ändra den senare. Det gör den till en pålitlig punkt att återvända till. Om du vill köra eller redigera en checkar du ut den till en ny kopia (se [Gå tillbaka](#go-back)).

## Konsekvent som efter ett strömavbrott

En kontrollpunkt av en applikation som körs är kraschkonsekvent: den innehåller det som ett plötsligt strömavbrott skulle lämna kvar på disken. Databaser med journal eller write-ahead-logg (PostgreSQL, MySQL, SQLite och de flesta andra) återhämtar sig från det tillståndet vid nästa start, precis som efter ett strömavbrott. Skrivningar som fortfarande finns i applikationens minne ingår inte i kontrollpunkten. Stoppa applikationen med `rdc repo down` före commit om du vill ha ett helt stilla tillstånd.

## Läs historiken

```bash
rdc repo log my-app:work
```

`log` listar kontrollpunkterna bakom en arbetskopia, den senaste först, med varje meddelande, författare och tidpunkt. Det läser bara historikposterna, så det låser inte upp något och förblir snabbt hur många kontrollpunkter det än finns.

## Se vad som har ändrats

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` listar filerna som har lagts till, ändrats, tagits bort eller bytt namn mellan två relaterade tillstånd, till exempel en kontrollpunkt och arbetskopian, eller två kontrollpunkter. Det fungerar utan att läsa repositoryts data, så kostnaden följer ändringens storlek och inte repositoryts. `--content <path>` visar skillnaden rad för rad i en textfil. Se [rdc repo diff](/sv/docs/repo-diff) för alla alternativ.

## Gå tillbaka

Att gå tillbaka skriver aldrig över något. `checkout` kopierar en kontrollpunkt till en **ny** skrivbar kopia, och arbetskopian och alla kontrollpunkter förblir som de var:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Det första argumentet är ett grennamn på arbetskopian (se [Grennamn](#branch-names)) eller, utan `--from`, hela GUID:t för en kontrollpunkt, så som `rdc repo commit` och `rdc repo log` skriver ut det. Skrivet som `<guid>@<machine>` anger det också maskinen där kontrollpunkten finns. Starta den nya kopian, kontrollera den och behåll eller ta bort den. När den ska ersätta produktionen gör `rdc repo promote my-app:rollback-test` den till produktionsrepository. Att befordra är destruktivt, eftersom det ersätter det som finns i produktionen. Det ändrar alltså ett grand-repository och kräver alltid godkännande, ett tryck med passkeyn när konfigurationen finns i [Konfigurationslagring](/sv/docs/config-storage).

## Slå ihop

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Sammanslagningen är avsiktligt grovkornig. Utan `--resolve` tar målet över hela källans tillstånd. Med `--resolve ours` eller `--resolve theirs` kommer filer som ändrats på en sida från den sidan, och filer som ändrats på båda sidor tas i sin helhet från den sida flaggan anger. Det finns ingen sammanslagning rad för rad och inga konfliktmarkörer. Se [Slå ihop och städa](/sv/docs/repo-branching-merge).

## Städa

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Ingenting tas bort automatiskt: det finns ingen regel för lagringstid. En kontrollpunkt tar bara diskutrymme för den data som har ändrats efter den, men det blir mer med tiden, så lagringen växer med varje kontrollpunkt tills `gc` körs. `gc` tar bort de kontrollpunkter som inget grennamn och inget `HEAD` når, och bara med `--apply`. Det som en befordran har ersatt, posterna med taggen `pre-promote-`, lämnas orört.

## Grennamn

```bash
rdc repo branch my-app:work --branch before-migration
```

Ett grennamn pekar på den senaste kontrollpunkten för en arbetskopia, så att `checkout` kan ange namnet i stället för ett GUID. Grennamn, `HEAD` och noteringen av tidigare positioner finns i CLI:ts lokala konfiguration, inte på maskinen, samma uppdelning som git gör mellan objekt och referenser. När du skickar en kontrollpunkt till en annan maskin följer kontrollpunkten med, inte dess grennamn.

## För AI-agenter

[MCP-servern](/sv/docs/ai-agents-mcp) erbjuder samma åtgärder som verktyg: `repo_commit`, `repo_log`, `repo_diff` och `repo_checkout`. En agent kan ta en kontrollpunkt före ett riskfyllt steg, läsa vad arbetet ändrade och börja om från en kontrollpunkt på en ny kopia, utan att röra produktionen. Att ändra ett produktionsrepository nekas fortfarande om inte en människa uttryckligen tillåter det, se [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety).

## Vad en kontrollpunkt kostar

Varje kontrollpunkt är ett nytt repository med en egen licens, och det är varje checkout också.

- **Med ett konto** (gratiskonto eller en betald plan) använder varje kontrollpunkt och varje checkout en serveruppsättning ur planens månatliga kvot. [Planens gränser](/sv/docs/subscription-licensing) anger uppsättningarna per månad. En kontrollpunkt använder exakt en uppsättning, och när licensen förnyas senare används ingen.
- **Kontrollpunkter räknas inte mot gränsen för repositoryn.** Gränsen räknar bara ursprungliga repositoryn, så en lång historik gör aldrig att en plan går över den.
- **Utan konto** (gratislicensen) använder varje kontrollpunkt och varje checkout en av de 3 gratislicenser som en maskin kan ha samtidigt, var och en giltig i 48 timmar.

Fler kontrollpunkter är ett skäl att gå över till en betald plan: den större kvoten för uppsättningar räcker till täta kontrollpunkter, till exempel en före varje körning av en agent.

**Relaterat:** [Git-liknande förgrening](/sv/docs/repo-branching), [rdc repo diff](/sv/docs/repo-diff), [Handledning om förgrening](/sv/docs/tutorial-branching), [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety).
