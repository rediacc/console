---
title: Uovervåget tidsrum og maskinnøgle
description: "Lad agenten arbejde videre natten over, når ingen er der: et tidsrum på 8, 12 eller 24 timer eller en maskinnøgle, og risikoen ved begge dele."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: da
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Som udgangspunkt sker der ikke noget på et teams maskiner, mens ingen er til stede. En teamadministrator kan tillade, at agenten arbejder videre uovervåget i et fast tidsrum, og en ejer af organisationen kan i stedet vælge en maskinnøgle til, som virker i højst 30 dage. Begge dele gælder kun rettelser, der sikkert kan udføres automatisk ([Agentisk drift](/da/docs/agentic-operations#findings)).

## Åbn et tidsrum

1. Ved oplåsningen markerer en teamadministrator **Lad agenten arbejde, mens ingen er her**.
2. Vælg 8, 12 eller 24 timer.
3. Læs advarslen nedenunder, og markér dens afkrydsningsfelt. Det er ikke markeret fra start, og tidsrummet åbner først, når det er markeret. Accepten registreres med tekstens version, tidspunktet, brugeren og organisationen. En ny version af teksten skal accepteres igen før næste brug.

I tidsrummet:

- Executoren åbner de godkendte maskiner og repositories samt konfigurationens SSH-nøgle og indstillinger i sin arbejdshukommelse ([detaljer](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Godkendelsen ligger forseglet på kontoserveren, indtil den udløber.
- Den kører sundhedstjekkene med teamets interval og udfører kun rettelser, der sikkert kan udføres automatisk.
- Alle andre rettelser og alle valg, der kan medføre datatab, venter som et spørgsmålskort i den automatiske chat, og teamadministratorerne får en meddelelse og en advarsel.
- Executoren melder tilbage hvert 2. minut. Et tidsrum, der har været tavst i 10 minutter, markeres som stoppet, der oprettes et fund om, at agenten er stoppet, og den administrator, der åbnede tidsrummet, og teamadministratorerne advares.

## Når tidsrummet slutter

Executoren begynder ikke nyt arbejde og beder den administrator, der åbnede tidsrummet, om at vælge et af to svar. Med **Fortsæt, indtil den aktuelle opgave er færdig (højst 2 timer)** får den igangværende opgave lov at fortsætte, indtil den er færdig, dog senest indtil godkendelsen udløber, og derefter fjernes containeren. Med **Fjern containeren nu** fjernes den straks. Når arbejdet er afsluttet, kasserer executoren de åbnede dele af konfigurationen. Agentens chathistorik gemmes.

## Risici

Mens ingen holder øje, kan agenten stoppe en tjeneste, slette data, som en rettelse berører, eller udføre en forkert ændring. Rediacc bruger AI, og AI kan tage fejl. Rediaccs vilkår gælder for alt, hvad agenten gør i et tidsrum.

Trin, der kan medføre datatab, er aldrig dækket af et tidsrum, en tilladelse eller en agenttilladelse. Hvert af dem stiller sit eget spørgsmål, når det køres. Funktionen er slået fra for alle installationer, indtil Rediacc har markeret den gældende samtykketekst som gennemgået, og indtil da er valget deaktiveret med den begrundelse.

## Maskinnøglen

En ejer af organisationen kan vælge en nøgle til, som en maskine opbevarer, til uovervågede tjek uden tidsrum. Den åbner de godkendte maskiner og repositories samt konfigurationens SSH-nøgle og indstillinger, og den indeholder ikke organisationsnøglen. Den har samme begrænsning til sikre automatiske rettelser og samme krav om gennemgang.

Advarselsteksten er strengere: Indtil den tilbagekaldes eller udløber (efter højst 30 dage), kan nøglen på maskinen åbne de godkendte maskiner og repositories med deres hemmeligheder. Accepten registreres separat, og nøglen står på listen med knappen **Tilbagekald**. En stjålet nøgle er et sikkerhedsbrud, og ejeren får besked gennem meddelelsen om brud. Slå den kun til på en maskine, der er betroet både fysisk og administrativt.

## Relateret

- [Agentisk drift](/da/docs/agentic-operations)
- [Sikkerhedsvarsler](/da/docs/security-advisories)
- [Sikkerhedsmodel](/da/docs/security-model)
