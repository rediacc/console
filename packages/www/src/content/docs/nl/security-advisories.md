---
title: Beveiligingsadviezen
description: Hoe beveiligingsadviezen een team bereiken, hoe de blootstelling wordt gecontroleerd, wie een oplossing goedkeurt en hoe u regelt wat u ontvangt.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: nl
sourceHash: "07c071a3bfbb96a4"
---

# Beveiligingsadviezen

Rediacc volgt openbare bronnen over kwetsbaarheden, selecteert en bewerkt de meldingen die ertoe doen en levert ze als dossier aan elk team. Een dossier legt vast of de containers van het team getroffen zijn, wie ermee bezig is en welke oplossing is gekozen en goedgekeurd.

## Bronnen en de samengestelde feed

- **Bronrecords** komen uit de OSV-database en de CISA-lijst Known Exploited Vulnerabilities. Een bron die niet bereikbaar is, wordt getoond als niet opgehaald sinds een tijdstip, nooit als schoon.
- **Samengestelde adviezen** zijn de door Rediacc gepubliceerde meldingen: getroffen componenten en versies, een controle op blootstelling, een prompt voor de oplossing, een ernstniveau en een markering voor bekend misbruik. Ze komen binnen als ondertekende feed, en de handtekening van elke melding wordt vóór gebruik gecontroleerd.

Installaties zonder netwerkverbinding importeren een feedbestand met `rdc advisory import <file>`.

## Voorkeuren

De kaart **Beveiligingsadviezen** in de instellingen bepaalt een minimale ernst, componenten die worden overgeslagen en of u rondzendingen ontvangt. Een rondzending gaat naar elk team, omdat pas na controle bekend is wie getroffen is. Ze bereikt standaard de eigenaar en de teambeheerders, en elke gebruiker kan zich afmelden. Teams met stacklabels ontvangen ook de adviezen die daarbij passen ([Agentische werking](/nl/docs/agentic-operations#stack-labels)).

## Het dossieroverzicht

`/account/advisories` toont de dossiers van een team met ernst, status, getroffen repository's en oordelen, wie het dossier heeft geclaimd, de gedeelde chat en openstaande vragen.

| Actie | Effect |
|---|---|
| **Nu controleren** | Voert de controle op blootstelling uit |
| **Oplossen met AI** | De klik met toestemming die het model bij de eigen provider van het lid start |
| **Claimen** | Markeert dat het lid ermee bezig is; anderen zien wie dat is en doen mee in de chat |
| **Overslaan**, **Uitstellen** | Sluit het dossier met een reden, of verbergt het voor 1, 7 of 30 dagen |

## Controle op blootstelling

`rdc advisory check <advisory-id> [<repo-ref>...]` voert de controle van het advies uit op containers, zonder aanroep van een model, en geeft elke container een oordeel: blootgesteld, kwetsbaar maar onbereikbaar, niet getroffen of onbekend (nooit als veilig behandeld). Zie [Beveiligingsadviezen: controles en oplossingen](/nl/docs/security-advisories-fixes#exposure-check).

## Strategieën voor oplossingen

De [strategieën](/nl/docs/security-advisories-fixes#strategies) zijn vastgelegd, elk met het gegevensverlies erbij vermeld. De vraagkaart die ze aanbiedt, is gepland en nog niet aangesloten.

## Goedkeuringen

Op dit moment werkt de assistent in de dossierchat zoals in elke andere chat: hij vraagt goedkeuring vóór sommige stappen, en andere stappen kunnen zonder vraag worden uitgevoerd ([Chat met de assistent](/nl/docs/ai-console#assistant-chat)). Gepland en nog niet aangesloten: een teambeheerder beantwoordt de vraag naar de strategie, het bereik van de goedkeuring en elke keuze met gegevensverlies, en het eerste antwoord geldt en wordt opgeslagen met de naam van wie antwoordde.

Zodra dat is aangesloten, dekt één goedkeuring een enkele stap, elke voor gegevens veilige stap van de gekozen strategie op één repository, dezelfde strategie op elke getroffen repository of een doorlopende toestemming voor de veilige stappen van het advies op genoemde repository's. Een goedkeuring is gebonden aan het plan, dus een ander plan heeft een eigen goedkeuring nodig, en ze vervalt na 24 uur. Een stap waarbij gegevens verloren kunnen gaan, wordt nooit vooraf goedgekeurd: die vraagt bij het uitvoeren om goedkeuring, en geen doorlopende toestemming heft dat op.

### Goedkeuren vanuit een melding

1. Open de melding. Die opent het verzoek op `/account/approve/`.
2. Lees het plan, dat wordt getoond voordat er iets wordt gevraagd.
3. Keur goed met een passkey die aan dat verzoek is gebonden. Zonder passkey worden de ingelogde sessie en een extra verificatie gebruikt.

Op dezelfde pagina keurt u ook opdrachten goed die de CLI voorlegt, met een controlecode. Keur alleen goed wanneer die overeenkomt met de code die wordt getoond waar de opdracht is uitgevoerd. Een verlopen verzoek kan niet worden goedgekeurd.

## Samenstellen (root)

`/account/admin/advisories` is de redactiepagina van de root-installatie. De pagina toont bronrecords, bewerkt samengestelde adviezen, toont een voorbeeld ervan tegen testgevallen voor de controle en publiceert ze of trekt ze in. **Opstellen met AI** gebruikt Rediacc-credits. Een rondzendvlag opent een dossier voor elk team.

## Gerelateerd

- [Beveiligingsadviezen: controles en oplossingen](/nl/docs/security-advisories-fixes)
- [Agentische werking](/nl/docs/agentic-operations)
- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
