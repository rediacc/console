---
title: "Dataregio's"
description: "Waar accountgegevens worden opgeslagen, wat per regio is gegarandeerd en hoe regionale dataresidentie werkt."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: nl
sourceHash: "5f34880b7a0065fa"
---

# Dataregio's

Een account wordt in één dataregio aangemaakt, en de gegevens ervan worden in de opslag van die regio bewaard. De keuze is definitief: een account kan niet naar een andere regio verhuizen, en er is geen migratiepad. De regio moet aansluiten bij waar de gegevens wettelijk moeten staan, niet bij waar de servers nu staan.

## Regio's

| Regio | Domein | Locatie |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Europese Unie |
| Verenigde Staten (VS) | `us.rediacc.cloud` | Oostelijk Noord-Amerika |
| Azië-Pacific | `asia.rediacc.cloud` | Azië-Pacific |

De locatie is een Cloudflare-regio, niet een stad met een datacenter, en Cloudflare, een Amerikaans bedrijf, belooft geen stad.

Het product draait op de `rediacc.cloud`-domeinen. De documentatie en de marketingsite staan op `www.rediacc.com`, waar de regiokiezer bij de registratie een regio voorstelt op basis van de locatie van de bezoeker. Bij het inloggen stuurt de kiezer u na een kort aftellen, dat u kunt annuleren, door naar de regio van het account. Bedrijven met een eigen deployment gebruiken in de kiezer de optie “Enterprise-klant?”. Alleen het domein van het e-mailadres wordt verzonden om de regio te vinden, en het adres wordt alleen gebruikt om de inlogpagina vooraf in te vullen.

## Wat in de regio blijft

- **Accountgegevens:** e-mailadres, naam, organisatie, teamlidmaatschappen, machinenamen en het auditlogboek. Deze zijn bij Cloudflare leesbaar.
- **Facturerings- en abonnementsgegevens:** abonnement, activeringen en uitgegeven licenties.
- **Versleutelde configuratieblobs:** op de client versleuteld, onleesbaar voor de server.
- **Gehoste back-ups:** vóór het uploaden versleuteld met sleutels die de klant in bezit heeft.
- **Transactionele e-mail:** wachtwoordherstel, inloglinks en meldingen, verzonden vanaf een regionaal endpoint. Azië-Pacific gebruikt het EU-endpoint.

## Wat wereldwijd is

- **Release-artefacten van de CLI:** openbare binaire bestanden op een wereldwijd CDN.
- **Marketingsite en documentatie:** wereldwijd aangeboden vanaf edge-locaties.

## Infrastructuur per regio
<!-- proof: telemetry-endpoint -->

| Onderdeel | EU | VS | Azië-Pacific |
|---|---|---|---|
| Database | Voorkeur Oost-Europa | Voorkeur oostelijk Noord-Amerika | Voorkeur Azië-Pacific |
| Opslag van configuraties, back-ups en auditgegevens | EU-jurisdictie (gegarandeerd) | Geen jurisdictie (naar beste kunnen) | Geen jurisdictie (naar beste kunnen) |
| E-mail | Frankfurt | Virginia | Frankfurt |

In de EU-regio valt de opslag voor configuraties, back-ups en het auditlogboek onder een gegarandeerde jurisdictie, die Cloudflare als harde beperking afdwingt. De plaatsing van de database en de opslag in de VS en Azië-Pacific gebruiken locatievoorkeuren (location hints), die naar beste kunnen worden gevolgd. Cloudflare garandeert niet dat ze in de aangegeven regio draaien.

Cloudflare blijft een Amerikaans bedrijf onder Amerikaans recht. Bij elk abonnement met een account kunt u de accountdienst ook op een eigen server draaien: zie [On-premise-installatie](/nl/docs/on-premise).

Elke regio heeft een eigen database en opslag, en er zijn geen query's tussen regio's. Drie gegevensstromen gaan over regiogrenzen. E-mail voor Azië-Pacific vertrekt vanaf het EU-endpoint. Telemetrie uit elke regio gaat naar één endpoint in de EU. Heeft een organisatie de tekst over Rediacc AI aanvaard, dan gaan haar chats via het wereldwijde netwerk van Cloudflare naar Anthropic. Anthropic kan ze verwerken in de Verenigde Staten, Europa, Azië en Australië, en slaat gegevens op in de Verenigde Staten. De [Verwerkersovereenkomst](/nl/data-processing-agreement) bevat de details.

## Versleuteling van de configuratie

Configuratieblobs worden vóór het uploaden op de client versleuteld, zodat de server alleen versleutelde tekst heeft. Eén organisatiesleutel versleutelt elke configuratie, en elk lid opent die met een passkey of herstelcode. De server heeft die sleutel nooit. Zie [Configuratieopslag](/nl/docs/config-storage).

## Voor een compliancebeoordeling

- Een gebruikersaccount bestaat in precies één regio.
- Elke regio heeft een eigen database en opslagbucket.
- Rediacc bewaart de organisatiesleutel alleen in verzegelde vorm en kan die niet openen. De gehoste opdrachtdienst ontvangt de sleutels van de configuratiedelen die hij opent ([welke delen, en hoe lang](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Gerelateerd

- [Naleving van de AVG](/nl/docs/legal-gdpr)
- [Datasoevereiniteit](/nl/docs/legal-data-sovereignty)
- [Configuratieopslag](/nl/docs/config-storage)
- [Accountbeheer](/nl/docs/account-management)
