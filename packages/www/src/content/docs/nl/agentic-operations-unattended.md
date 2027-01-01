---
title: Tijdvenster zonder toezicht en machinesleutel
description: "Laat de agent 's nachts doorwerken als er niemand is: een tijdvenster van 8, 12 of 24 uur of een machinesleutel, en de risico's van beide."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: nl
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Standaard gebeurt er niets op de machines van een team zolang niemand aanwezig is. Een teambeheerder kan de agent toestaan om binnen een vast tijdvenster zonder toezicht door te werken, en een eigenaar van de organisatie kan in plaats daarvan kiezen voor een machinesleutel, die hoogstens 30 dagen werkt. Beide gelden alleen voor veilige oplossingen (auto-safe) ([Agentische werking](/nl/docs/agentic-operations#findings)).

## Een tijdvenster openen

1. Bij het ontgrendelen vinkt een teambeheerder **De agent laten werken terwijl niemand aanwezig is** aan.
2. Kies 8, 12 of 24 uur.
3. Lees de waarschuwing hieronder en vink het selectievakje aan. Het staat standaard uit, en het tijdvenster gaat pas open als het is aangevinkt. De aanvaarding wordt vastgelegd met de tekstversie, het tijdstip, de gebruiker en de organisatie. Een nieuwe tekstversie vraagt vóór het volgende gebruik opnieuw om akkoord.

Tijdens het tijdvenster:

- De executor opent in zijn werkgeheugen de goedgekeurde machines en repository's, de SSH-sleutel en de instellingen van de configuratie ([details](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). De goedkeuring ligt verzegeld op de accountserver totdat ze verloopt.
- Hij voert de controles uit volgens het teaminterval en past alleen veilige oplossingen (auto-safe) toe.
- Elke andere oplossing en elke keuze waarbij gegevens verloren kunnen gaan, wacht als vraagkaart in de geautomatiseerde chat, en de teambeheerders krijgen een melding en een waarschuwing.
- De executor meldt zich elke 2 minuten. Een tijdvenster waarvan 10 minuten niets is gehoord, wordt als gestopt gemarkeerd, er wordt een bevinding agent-stopped geopend, en de beheerder die het tijdvenster heeft geopend en de teambeheerders worden gewaarschuwd.

## Einde van het tijdvenster

De executor start geen nieuw werk en vraagt de beheerder die het tijdvenster heeft geopend om een van twee antwoorden te kiezen. Met **Doorgaan tot de huidige taak klaar is (hoogstens 2 uur)** mag de lopende taak doorgaan totdat ze klaar is, uiterlijk totdat de goedkeuring verloopt, en wordt daarna de container verwijderd. Met **De container nu verwijderen** gebeurt dat meteen. Wanneer het werk is beëindigd, gooit de executor de geopende delen van de configuratie weg. De chatgeschiedenis van de agent blijft bewaard.

## Risico's

Terwijl niemand toekijkt, kan de agent een dienst stoppen, gegevens verwijderen die een oplossing raakt of een verkeerde wijziging toepassen. Rediacc gebruikt AI, en AI kan fouten maken. De voorwaarden van Rediacc gelden voor alles wat de agent in een tijdvenster doet.

Stappen met gegevensverlies vallen nooit onder een tijdvenster, een doorlopende toestemming of een machtiging. Elke stap stelt zijn eigen vraag wanneer hij wordt uitgevoerd. De modus blijft voor elke installatie uit totdat de geldende toestemmingstekst door Rediacc als beoordeeld is gemarkeerd, en tot dan is de optie uitgeschakeld met die reden.

## De machinesleutel

Een eigenaar van de organisatie kan kiezen voor een sleutel op de machine voor controles zonder toezicht en zonder tijdvenster. Die sleutel opent de goedgekeurde machines en repository's, de SSH-sleutel en de instellingen van de configuratie, en bevat de organisatiesleutel niet. Hiervoor gelden dezelfde beperking tot veilige oplossingen (auto-safe) en dezelfde beoordeling vooraf.

De waarschuwingstekst is strenger: totdat hij wordt ingetrokken of verloopt (na hoogstens 30 dagen), kan de sleutel op de machine de goedgekeurde machines en repository's met hun geheimen openen. De aanvaarding wordt apart vastgelegd, en de sleutel staat in de lijst met een knop **Intrekken**. Een gestolen sleutel is een datalek, en de eigenaar wordt daarover geïnformeerd via de melding van het datalek. Schakel dit alleen in op een machine die fysiek en beheersmatig wordt vertrouwd.

## Gerelateerd

- [Agentische werking](/nl/docs/agentic-operations)
- [Beveiligingsadviezen](/nl/docs/security-advisories)
- [Beveiligingsmodel](/nl/docs/security-model)
