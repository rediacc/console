---
title: Agentische werking
description: Bevindingen, de teambabysitter, geautomatiseerde chats, stacklabels en Feedback delen in het webportaal van Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: nl
sourceHash: "65ce84b8bfcd76de"
---

Met agentische werking worden problemen op de machines van een team werk dat het team kan zien en oppakken. Elk probleem dat de controles vinden, zoals een gestopte container of een achterstallige back-up, opent één gedeelde chat. Een beveiligingsadvies opent in plaats daarvan een dossier, en de chat daarvan start wanneer een lid **Oplossen met AI** kiest. De controles die problemen vinden, zijn deterministisch en roepen geen model aan. Een model draait pas na een klik van een persoon.

## Bevindingen

Elk probleem is een bevinding met een bron (beveiligingsadvies, gezondheid, back-up, forensisch onderzoek of feedback), een code, een ernstniveau (info, waarschuwing, fout of kritiek) en een onderwerp. Een bevinding is open, in behandeling, opgelost, uitgesteld of genegeerd. Als een bevinding verdwijnt, wordt de chat ervan als opgelost gemarkeerd en bewaard.

Elke code hoort bij een oplossingsklasse die de zelfstandigheid van de agent beperkt:

- **Auto-safe.** Herstelacties met weinig risico, zoals een container herstarten of ongebruikte images opschonen. Ze draaien als er een teamlid aanwezig is en binnen een [tijdvenster zonder toezicht](/nl/docs/agentic-operations-unattended).
- **Auto-with-backup.** Draait alleen na een geslaagde snapshot en nadat een persoon de vraagkaart heeft beantwoord.
- **Operator-only.** De chat toont de exacte opdracht en voert die nooit uit.

Oplossingen voor beveiligingsadviezen zijn nooit automatisch ([Beveiligingsadviezen](/nl/docs/security-advisories)).

De server bewaart alleen codes, ernstniveaus, statussen en gehashte onderwerpen. Repositorynamen, containernamen en logregels blijven in de versleutelde inhoud van de chat en zijn alleen leesbaar met een ontgrendelde configuratie. Een mislukte back-up komt binnen als een redencode, en de details in vrije tekst worden op de machine versleuteld.

## De teambabysitter inschakelen

1. Een teambeheerder opent de teaminstellingen.
2. Stel het controle-interval in: uit (de standaard), 15 minuten, 30 minuten, 1 uur of 4 uur.

De controles draaien in de browser van één teamlid dat de console open en ontgrendeld heeft, en zonder zo'n lid draait er niets. Met een interval van 1 uur opent een container die om 09:10 is gestopt, uiterlijk om 10:10 een chat. Slechts één ontgrendelde sessie tegelijk voert controles uit.

## Geautomatiseerde chats

Elke nieuwe of gewijzigde openstaande bevinding opent één chat of werkt die bij. De chat begint met deterministische tekst zoals de container, de exitcode en de laatste logregels. Geautomatiseerde chats worden met het team gedeeld en staan in het gedeelte **Geautomatiseerd** van de chatgeschiedenis, boven Vastgezet.

Een antwoord is de klik van toestemming die het model start van de gebruikte AI-provider. Bij een auto-safe-oplossing markeert **Oplossen** de bevinding voor het hele team als in behandeling en wordt de chat ervan geopend. De assistent vraagt het lid om goedkeuring vóór sommige stappen, en andere stappen kunnen zonder vraag worden uitgevoerd ([Chat met de assistent](/nl/docs/ai-console#assistant-chat)).

## Stacklabels

Stacklabels benoemen de componenten die een repository draait, zoals nginx, postgres of php. Ze sturen beveiligingsmeldingen naar het juiste team. Ze worden onversleuteld opgeslagen en komen uit een vaste lijst met componenten.

1. Selecteer **Labels voorstellen** bij een repository. Een kort gesprek met de agent leest de compose-bestanden, images en draaiende processen. Een label heeft als bewijs een draaiend proces, een image-laag of een geïnstalleerd pakket nodig, en bij elk label staat één regel van dat bewijs.
2. Keur elk label goed, bewerk het of wijs het af. Daarvóór wordt niets opgeslagen.
3. Of voeg componenten uit de lijst met de hand toe of verwijder ze, zonder de agent.

## Feedback delen

**Feedback delen** staat in het plusmenu van het invoerveld. Na een crash van de executor, een mislukte beurt of een paginafout toont de chat ook een kaart die dit aanbiedt, en er wordt geen model aangeroepen totdat op de kaart wordt geklikt. De agent stelt een paar vragen en stelt daarna een rapport op waaruit gevoelige details zijn verwijderd. Er wordt niets verzonden totdat het concept is goedgekeurd.

Een regel onder de chatbalk luidt “Rediacc gebruikt AI en kan fouten maken.” en linkt naar deze pagina.

## Gerelateerd

- [Tijdvenster zonder toezicht en machinesleutel](/nl/docs/agentic-operations-unattended)
- [Beveiligingsadviezen](/nl/docs/security-advisories)
- [AI in het webportaal](/nl/docs/ai-console)
