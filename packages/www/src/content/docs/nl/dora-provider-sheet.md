---
title: "DORA-informatieblad over de aanbieder"
description: "Gegevens over de aanbieder die een financiële entiteit in haar DORA-informatieregister overneemt: juridische identiteit, diensten, datalocaties, onderaannemers, opzegtermijnen en toepasselijk recht."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: nl
sourceHash: "2e99d5a345f79c07"
---

Dit blad bevat wat een financiële entiteit volgens [Verordening (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) doorgaans in haar informatieregister overneemt over een derde aanbieder van ICT-diensten (Uitvoeringsverordening (EU) 2024/2956, sjablonen B_02.02, B_05.01 en B_05.02). Het vermeldt wat Rediacc vandaag levert. Onderdelen die gepland maar nog niet geleverd zijn, zijn als gepland gemarkeerd. De classificatie van de dienst, de beoordeling van de kriticiteit en het register zelf blijven bij de financiële entiteit. Zie voor de koppeling met de regelgeving [NIS2 en DORA](/nl/docs/legal-nis2-dora).

## Identiteit van de aanbieder

<!-- proof: provider-entity -->

| Veld | Waarde |
|---|---|
| Juridische naam | {{legalName}} |
| Land van registratie | Estland |
| Register | {{registerName}} |
| Registratienummer | {{registryCode}} |
| EUID | Nog te bevestigen aan de hand van het uittreksel uit het Estse handelsregister; op verzoek verstrekt |
| Btw-nummer | {{vatNumber}} |
| Statutair adres | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estland |
| LEI | Geen |

## Diensten en datalocaties

<!-- proof: region-hosts -->

### Diensten en registertypen

| Dienst | Wat het is | Diensttype in het register |
|---|---|---|
| Gehoste accountdienst | Het accountportaal en de API op `<region>.rediacc.cloud`: inloggen, organisaties, abonnementen, uitgifte van licenties, versleutelde configuratieopslag, gehoste back-upopslag, incidentregistraties, de gehoste opdrachtdienst en de AI-assistent. | S19, gehoste dienst |
| On-premise-software | De `rdc`-CLI en de Rediacc-agent op de server, die de financiële entiteit op haar eigen machines uitvoert. Repositorygegevens blijven op die machines. | S13 (softwarelicentie) met S03 (ICT-projectbeheer en -ondersteuning) wanneer ondersteuning wordt afgenomen |

Welke rijen van toepassing zijn, hangt af van wat de financiële entiteit gebruikt. De registertypen zijn een voorgestelde koppeling. De entiteit maakt de definitieve keuze volgens haar eigen registerregels.

### On-premise-optie

Repository's, hun Docker-daemons en hun gegevens draaien op machines die de financiële entiteit beheert, en `rdc` bereikt ze via SSH. Rediacc verwerkt gegevens van draaiende repository's alleen wanneer de entiteit [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) of de AI-assistent gebruikt. Gehoste back-ups worden, als ze worden gebruikt, door Rediacc opgeslagen en zijn versleuteld met sleutels die de klant beheert. Het gebruik van de gehoste accountdienst blijft optioneel voor de functies voor licenties, configuratie en back-ups. Zie [Architectuur](/nl/docs/architecture) en [Datasoevereiniteit](/nl/docs/legal-data-sovereignty).

### Datalocaties

Een account bevindt zich in één regio en blijft daar. De regio wordt bij de registratie gekozen en kan daarna niet worden gewijzigd.

| Regio | Domein | Locatie | Garantie voor plaatsing |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Europese Unie | Configuratie, gehoste back-ups en opslag van auditbestanden onder de EU-jurisdictie, afgedwongen door Cloudflare. De plaatsing van de database is een locatiehint. |
| Verenigde Staten | `us.rediacc.cloud` | Oostelijk Noord-Amerika | Locatiehints, naar beste vermogen |
| Azië-Pacific | `asia.rediacc.cloud` | Azië-Pacific | Locatiehints, naar beste vermogen |

Locaties zijn Cloudflare-regio's, geen benoemde datacenters. Transactionele e-mail voor de regio Azië-Pacific vertrekt vanaf het EU-eindpunt. Details staan in [Dataregio's](/nl/docs/data-regions).

## Onderaannemers en termijnen

<!-- proof: dpa-subprocessors -->

### Onderaannemers

De lijst komt overeen met sectie 7 van de [Verwerkersovereenkomst](/nl/data-processing-agreement). Alle vermeldingen zijn directe onderaannemers van Rediacc (rang 1 in de keten). De Verwerkersovereenkomst noemt geen diepere rang.

| Onderaannemer | Land | Rang | Functie |
|---|---|---|---|
| Cloudflare, Inc. | Verenigde Staten; wereldwijd netwerk | 1 | Hosting van het accountportaal en de API (Workers), de accountdatabase (D1), door Rediacc gehoste back-upopslag en objectopslag (R2), contentlevering, DNS, botbeveiliging op formulieren (Turnstile), de containers van de gehoste opdrachtdienst en de AI-assistent, en de opslag van activiteitenrapporten (Analytics Engine). Alleen als de klant de tekst over Rediacc AI heeft aanvaard: het doorgeven van de chat aan Anthropic (AI Gateway), en het logboek van deze aanroepen, zonder vragen en antwoorden |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | De AWS-regio die de accountregio bedient | 1 | Bezorging van transactionele e-mail zoals inloglinks, meldingen en facturen |
| Hostinger | Europese Unie (virtuele servers) | 1 | Eindpunt voor telemetrie en observability dat telemetriegegevens en servicelogs ontvangt |
| Anthropic Ireland, Limited | Ierland; verwerking in de Verenigde Staten, Europa, Azië en Australië, opslag in de Verenigde Staten; voor veiligheidscontroles, ondersteuning en beveiligingsincidenten ook in andere landen waar Anthropic of zijn groep werkt | 1 | Alleen als de klant de tekst over Rediacc AI heeft aanvaard: het beantwoorden van de chat met een AI-model |

Een modelprovider die een klant aan de AI-assistent of aan zijn eigen AI-agent koppelt, is geen onderaannemer, omdat de klant deze kiest en er zelf de overeenkomst mee heeft. De providers van Rediacc AI zijn onderaannemers, omdat Rediacc ze kiest en de overeenkomst met hen heeft.

### Termijnen

| Gebeurtenis | Termijn |
|---|---|
| Een onderaannemer toevoegen of vervangen | Ten minste 30 dagen vóór de wijziging, door de Verwerkersovereenkomst bij te werken en het e-mailadres van het account te informeren. Een redelijk bezwaar binnen die termijn kan leiden tot beëindiging van de betrokken diensten met terugbetaling van vooruitbetaalde vergoedingen. Voor Rediacc AI machtigt een eigenaar of beheerder de twee in de tekst genoemde bedrijven door die tekst te aanvaarden, en zij kunnen vanaf dat moment werken. |
| Wezenlijke wijziging van de Algemene voorwaarden | Ten minste 30 dagen voordat deze ingaat |
| Prijswijziging | Ten minste 30 dagen (maandelijks) of 60 dagen (jaarlijks) vóór de factureringsperiode waarin deze geldt |
| Herstel van een wezenlijke tekortkoming vóór beëindiging | 30 dagen na een kennisgeving in tekstvorm |
| Export van accountgegevens na beëindiging | Binnen 30 dagen, daarna verwijdering uit actieve systemen |
| Beveiligingsincident bij Rediacc | Vroegtijdige waarschuwing binnen 24 uur en melding binnen 72 uur, beide gerekend vanaf het moment dat Rediacc ervan weet, en een eindverslag binnen een maand na de melding. Zie [Reactie op beveiligingsincidenten](/nl/docs/security-incident-response). |

Een eerste kennisgeving binnen 4 uur nadat Rediacc ervan weet, naar beste vermogen, voor organisaties met een DORA-profiel is gepland en nog niet geleverd. Het blijft een inspanning naar beste vermogen, geen garantie, totdat er een benoemde vervanger en een tweede alarmeringsroute zijn. Totdat dit is geleverd, geldt de vroegtijdige waarschuwing binnen 24 uur voor elke organisatie.

## Toepasselijk recht

<!-- proof: terms-governing-law -->

Op de Algemene voorwaarden is het recht van de Republiek Estland van toepassing. Met inachtneming van de geschillenbepalingen van de voorwaarden is de rechtbank van het district Harju (Harju Maakohus) in Tallinn exclusief bevoegd. De sectie over arbitrage geldt alleen voor klanten met hun hoofdvestiging in de Verenigde Staten.

## Incidentmeldingen en contact

<!-- proof: stage-deadlines -->

### Contact bij incidenten

| Doel | Contact |
|---|---|
| Beveiligingsincidenten en meldingen van kwetsbaarheden | [security@rediacc.com](mailto:security@rediacc.com) |
| Vragen over contract, gegevensbescherming en onderaannemers | [contact@rediacc.com](mailto:contact@rediacc.com) |

Incidentmeldingen van Rediacc bereiken de eigenaren, beheerders en het beveiligingscontact van een getroffen organisatie in het portaal en per e-mail. Een apart DORA-contactadres per organisatie is gepland en nog niet geleverd.

### Gepland en nog niet geleverd

- Een eerste kennisgeving binnen 4 uur na kennisneming, naar beste vermogen, voor organisaties met een DORA-profiel.
- Een DORA-contactadres per organisatie als ontvanger van incidentmeldingen.
- Concepten van DORA-incidentverslagen in de sjablonen van de Commissie, voor de eigen rapportage van de financiële entiteit.
- Het identificatieblok van Rediacc (juridische naam, registratienummer, EUID, LEI als die er is) afgedrukt op elke incidentmelding.

### Wat bij de financiële entiteit blijft

- Het informatieregister en de beoordeling van de kriticiteit.
- De classificatie van incidenten en de keuze wat bij de bevoegde autoriteit wordt ingediend.
- Contractvoorwaarden buiten dit blad, het testprogramma en de informatie over het leidinggevend orgaan.
