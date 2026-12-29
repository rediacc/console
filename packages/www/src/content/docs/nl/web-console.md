---
title: Webconsole
description: Gebruik de hele rdc-CLI vanuit de browser met formulieren, resourcekiezers, goedkeuringen en uitvoeringsgeschiedenis
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: nl
sourceHash: "e6ce3d4fb23bbd02"
---

# Webconsole

De webconsole is een browserinterface boven op de `rdc`-CLI op `/account/console`. Ze wordt uit het CLI-contract gegenereerd, dus elke opdracht heeft een formulier met validatie en resourcekiezers, en nieuwe opdrachten verschijnen automatisch. Elke opdracht die [via een proxy kan draaien](/nl/docs/proxy-and-executor#what-can-run-through-a-proxy), heeft ook een knop Uitvoeren.

De console is een betaalde functie, verborgen in het Free-abonnement, en op rollen afgeschermd, zodat een beheerder van de organisatie bepaalt wie haar ziet.

## De configuratie ontgrendelen

De console leest machines, repository's en andere resources uit de versleutelde [configuratieopslag](/nl/docs/config-storage) en ontsleutelt ze in de browser.

- **Vergrendeld** kunt u de opdrachtencatalogus en alle formulieren bekijken.
- **Ontgrendeld** kunnen opdrachten worden uitgevoerd en worden de kiezers gevuld uit de configuratie. Ontgrendel met een ontgrendelsleutel of de herstelcode.

Eén keer ontgrendelen geldt voor elk open tabblad, en na herladen blijft de console ontgrendeld. Geheimen worden gemaskeerd weergegeven, en er wordt telkens één waarde gedurende 2 minuten zichtbaar gemaakt. De configuratie wordt vergrendeld op verzoek, bij uitloggen of na de inactiviteitstijd die het lid kiest (5 minuten tot 4 uur, standaard 30 minuten), met een maximum dat de organisatie instelt. Als een team meerdere configuraties heeft, opent de console de standaardconfiguratie van het team. Zie [Configuraties per team](/nl/docs/config-storage#configs-per-team).

## Een opdracht uitvoeren

1. Zoek de opdracht in de catalogus of met het opdrachtenpalet (Cmd-K of Ctrl-K).
2. Vul het formulier in. Kiezers tonen machines, repository's, datastores, opslag, clusters, cloudproviders en back-upstrategieën, en een handmatig getypte waarde wordt ook geaccepteerd.
3. Klik op **Uitvoeren**. Waar de opdracht eerst iets vraagt, staat de vraag op de pagina onder het formulier ([Goedkeuringen](#approvals)). De opdracht en de sleutels van de configuratiedelen die de dienst daarvoor opent, gaan versleuteld naar de opdrachtdienst, en de uitvoer stroomt terug. Zie [wat de gehoste opdrachtdienst opent, en hoe lang](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopieer de bijbehorende CLI-opdrachtregel die op het formulier staat naar een terminal of script.

Een uitvoering wordt als kaart getoond, met de stappen en het resultaat onder **Uitvoering** en de afgedrukte tekst onder **Uitvoer**. Een lange opdracht gaat op de achtergrond verder, en u kunt de pagina verlaten. Wordt de configuratie intussen vergrendeld, dan vraagt de kaart om te ontgrendelen en gaat daarna verder.

Kiezers filteren afhankelijk van elkaar: als u een machine kiest, beperkt de repositorykiezer zich tot die machine, en een ref-bouwer stelt `name:tag@machine` samen. Sommige kiezers voeren live een opdracht uit, bijvoorbeeld voor de containers op een machine.

Veel opdrachten die de configuratie wijzigen, zoals `config set` of `machine add`, draaien ook op de opdrachtdienst. De dienst geeft de wijziging terug, en de browser controleert die en slaat ze op. Opdrachten die daar niet kunnen draaien, zoals `config edit`, gaan naar de configuratie-editor van de console, waar de wijziging wordt versleuteld en gepusht. Zie [Proxy en executor](/nl/docs/proxy-and-executor) voor welke opdrachten op afstand worden uitgevoerd.

## Een opdracht typen

Ook het tekstvak van de assistent neemt opdrachten aan, op de eigen pagina en in het paneel naast elke andere pagina. Een regel die met `rdc` begint, wordt direct uitgevoerd, en er wordt geen model geraadpleegd. Wie `/` typt, opent een menu met de opdrachten en de recepten. Zie [Opdrachten in het tekstvak](/nl/docs/ai-console#commands-in-the-text-box).

## Recepten

Een recept leidt vraag voor vraag door een taak, bijvoorbeeld een eerste server, een kopie van een app of een back-up met een test. Recepten staan boven de lijst met alle opdrachten, bij **Aan de slag**, in een lege chat en in het menu achter `/`.

1. Kies een recept. Een kaart vermeldt wat het doet, welke opdrachten het hier uitvoert en wat er daarna blijft staan.
2. Beantwoord elke vraag met **Ja** of **Niet nu**. Alleen wat op dit systeem ontbreekt, wordt gevraagd, en elke opdracht vraagt om de goedkeuringen die ze altijd nodig heeft.
3. Aan het einde biedt het recept aan om te verwijderen wat het heeft gemaakt, of om het te houden.

Een recept gaat verder als er een andere pagina wordt geopend. **Niet nu** beëindigt het en noemt wat tot dan toe is gemaakt.

## Goedkeuringen

Een gevaarlijke opdracht wijzigt of verwijdert gegevens op een machine of repository en heeft een goedkeuring nodig.

- **Veilige modus (standaard).** De console toont de volledige opdracht en vraagt om één bevestiging met de goedkeuringssleutel, één keer geldig voor die opdracht. Een opdracht die iets vernietigt, vraagt ook om de naam van het doel, met de hand getypt.
- **Gevaarlijk toestaan.** Als de organisatie dit inschakelt, kan een lid het aanzetten voor 15 minuten tot 8 uur. Een banner toont de eindtijd, en het eindigt eerder als de configuratie wordt vergrendeld.
- **Valt er niet onder.** Ook als Gevaarlijk toestaan aanstaat, wordt voor grand-repository's en het verwijderen van een hele repository om bevestiging gevraagd, en Gevaarlijk toestaan geldt niet voor opdrachten die een AI voorstelt. De AI vraagt het lid om goedkeuring vóór sommige stappen, en andere stappen kunnen zonder vraag worden uitgevoerd.

Standaard keurt de ontgrendelpasskey ook goed. Zie [Ontgrendelsleutels en goedkeuringssleutels](/nl/docs/config-storage#unlock-keys-and-approval-keys).

## Een machine toevoegen

De opdrachtdienst maakt alleen verbinding met machines met een vastgelegde hostidentiteit. Bij een nieuwe machine toont de console de vingerafdruk en bevestigt een beheerder die één keer. Een gewijzigde hostsleutel wordt geweigerd tot een beheerder de nieuwe bevestigt.

## Navigeren

- **Opdrachten** in het menu bevat de recepten, een tegel voor elk soort resource en alle opdrachten.
- **Resourcepagina's** tonen machines, repository's en taken, met de opdrachten als acties erbij.
- **[Uitvoeringen](/nl/docs/portal-runs)** bewaart de opdrachten van de laatste 30 dagen, om een resultaat na te kijken en een opdracht opnieuw uit te voeren.

## Gerelateerd

- [Configuratieopslag](/nl/docs/config-storage)
- [Proxy en executor](/nl/docs/proxy-and-executor)
- [Beveiligingsmodel](/nl/docs/security-model)
