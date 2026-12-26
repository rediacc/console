---
title: Details van een uitvoering in het portaal
description: De pagina van één uitvoering, met toestand, uitvoerder, duur, stappen en uitvoer, en de knoppen Opnieuw uitvoeren en Nu uitvoeren.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: nl
sourceHash: "b631255504a41703"
---

# Details van een uitvoering in het portaal

Elke opgeslagen uitvoering heeft een pagina op **/account/console/runs/:runId**, die u bereikt via de link **Details van uitvoering** op een rij van [Uitvoeringen](/nl/docs/portal-runs). De titel luidt “opdracht op machine”, met het id van de uitvoering in kleine letters eronder.

## Vergrendelde configuratie
<!-- proof: run-facts -->

De uitvoer van een uitvoering is versleuteld met de configuratiesleutel van de organisatie. Zolang de configuratie vergrendeld is, toont de pagina alleen een slot en **Ontgrendel om deze uitvoering te bekijken**, met de vraag om te ontgrendelen. Niets over de uitvoering wordt gelezen of getekend totdat de configuratie is ontgrendeld, omdat zelfs de opdracht en de toestand zouden onthullen wat er is uitgevoerd.

## Gegevens en stappen
<!-- proof: run-facts -->

Na het ontgrendelen toont een kaart:

- **Toestand**, als tekst en als badge.
- **Uitgevoerd door**, de ingelogde gebruiker of een teamgenoot.
- **Gestart**, in de lokale tijd van de browser.
- **Duur**, of **Bezig** zolang de uitvoering nog loopt.
- **Foutcode**, voor een mislukte uitvoering.

Een uitvoering die stappen met tijdsduur heeft gemeld, krijgt een kaart **Stappen** met de tijd die elke stap kostte.

## Uitvoer
<!-- proof: run-output -->

De kaart **Uitvoer** toont de laatste 8 KB van wat de uitvoering heeft afgedrukt. Was de uitvoer langer, dan staat er een regel **De laatste 8 KB van de uitvoer worden getoond**. Een uitvoering die niets heeft afgedrukt, meldt **Er is geen uitvoer vastgelegd.**, en uitvoer die niet met de huidige sleutel kan worden geopend, meldt dat in rood.

## Live taak
<!-- proof: run-live -->

Een losgekoppelde uitvoering die nog loopt, krijgt een gedeelte **Live taak** dat de taak op de machine volgt, met de stappen en het logboek. Een afgeronde uitvoering vraagt nooit iets aan de executor, dus een machine die de taak niet meer kent, kan een opgeslagen resultaat niet in een fout veranderen.

## Opnieuw uitvoeren en Nu uitvoeren
<!-- proof: run-again -->

**Opnieuw uitvoeren** typt de opgeslagen opdrachtregel in de Terminal en voert niets uit, zodat elke normale controle nog steeds geldt wanneer u op Enter drukt. Opties die door het maskeren van geheimen zijn verwijderd, blijven leeg en worden genoemd bij **Opnieuw invoeren**, en opties die deze versie niet meer heeft, worden weggelaten en genoemd. De knop wacht totdat de uitvoering heeft geantwoord, en is uitgeschakeld met de reden erbij wanneer de opdracht niet meer bestaat.

**Nu uitvoeren** verschijnt alleen voor de uitvoerder van de uitvoering, en alleen voor een opdracht die niet destructief is en geen gemaskeerd argument had. Met één klik worden de opgeslagen argumenten ingediend en opent de pagina van de nieuwe uitvoering. Bij een uitvoering die de assistent heeft gestart, staat in plaats daarvan **Het gesprek openen**.

## Uitvoeringen die niet beschikbaar zijn
<!-- proof: run-facts -->

Een uitvoering die na 30 dagen is gewist, nooit heeft bestaan of bij een team hoort dat de kijker niet kan zien, krijgt één neutrale pagina: **Deze uitvoering is niet beschikbaar. Uitvoeringen worden 30 dagen bewaard.** met een link terug naar Uitvoeringen. Het antwoord is in alle gevallen hetzelfde, zodat het niets over de uitvoeringen van een ander team onthult. Een leesactie die om een andere reden mislukt, toont een zin en **Opnieuw laden**, dat alleen opnieuw leest.
