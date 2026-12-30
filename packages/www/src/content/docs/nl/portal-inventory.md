---
title: Inventaris in het portaal
description: "Zie in één oogopslag of elke server gezond is: per machine een statuskaart, en hoeveel back-upopslag, machines en AI-credits in gebruik zijn."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: nl
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventaris in het portaal

Inventaris is de startpagina van het portaal op **/account/dashboard**. De pagina beantwoordt in één oogopslag twee vragen: hoeveel van het abonnement in gebruik is en of elke machine gezond is.

## Gebruiksstrook

De strook boven de kaarten bevat drie tegels, in deze volgorde:

- **Back-upopslag** toont de gebruikte gehoste back-upruimte ten opzichte van het quotum van het abonnement. Als machines in de laatste 24 uur mislukte back-ups melden, voegt de tegel het aantal toe en hoeveel machines hebben gereageerd.
- **Machines** toont de machines die meetellen ten opzichte van het aantal dat het abonnement dekt, en hoeveel er nieuw zijn. Een nieuwe machine gaat na 7 dagen meetellen.
- **AI-credits** toont de resterende credits, of `Using your own provider` (in het Nederlands “U gebruikt uw eigen provider”) als de organisatie een eigen modelprovider gebruikt.

Elke tegel wordt gevuld zodra het eigen antwoord binnenkomt, dus een traag antwoord houdt de andere nooit op.

## Machinekaarten

Onder de strook krijgt elke machine van de ontgrendelde configuratie één kaart. Een kaart van een online machine toont:

- Meters voor **Datastore**, **Geheugen** en **Containers**.
- Het besturingssysteem, het aantal vCPU's en de uptime.
- De repository's, gegroepeerd op toestand: actief, aangekoppeld of gestopt.
- **Back-ups**, als het aantal repository's dat is geback-upt en geverifieerd, hoe lang geleden de laatste uitvoering was en een waarschuwing wanneer een actieve repository geen back-up heeft.
- Labels voor de certificaten en de eerstvolgende vervaldatum, de laatste scrub van de opslag en de geldige licenties.

Een machine die niet reageert, krijgt een Offline-kaart met de hint om te controleren of ze aanstaat en bereikbaar is. De vernieuwknop op een kaart leest alleen die machine opnieuw uit. **Machine bekijken** opent de eigen pagina van de machine.

Voor de kaarten moet de configuratie ontgrendeld zijn. Zolang die vergrendeld is, toont de pagina in plaats daarvan de melding dat ze vergrendeld is. Als de webconsole niet in het abonnement zit, toont de pagina een link naar het abonnement, en als de ontgrendelde configuratie geen machine bevat, meldt de pagina dat.

## De pagina van een machine of een repository

Beide pagina's beginnen met hoe het ervoor staat. De cijfers komen van de machine zelf, een paar seconden nadat de pagina is geopend.

Daaronder staat wat mensen het vaakst doen, zoals een kopie, een back-up met een test of een blik in het logboek. Deze machine of repository is al ingevuld. Daarna toont de pagina van een machine de repository's en de pagina van een repository de laatste uitvoeringen. De volledige lijst met opdrachten opent u via een regel verder naar beneden.

**Namen zonder app** toont repository's die de instellingen voor een machine noemen en die de machine niet heeft. **De naam verwijderen** controleert de machine nog eens en vraagt om bevestiging voordat er iets verandert.

## Meer aanvragen

Elke gebruikstegel heeft voor beheerders van de organisatie een knop **Meer aanvragen**. Die opent een dialoogvenster dat vraagt om de gewenste hoeveelheid en een optionele opmerking. Verzenden dient de aanvraag in, en de tegel toont dan in plaats van de knop de hoeveelheid die in afwachting is. Per soort staat er maar één aanvraag tegelijk open.
