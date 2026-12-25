---
title: "Naleving van PCI DSS"
description: "Hoe de versleuteling, de isolatie per repository en het auditlogboek van Rediacc aansluiten op de eisen van PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: nl
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 geldt voor elke organisatie die kaarthoudergegevens opslaat, verwerkt of verzendt. Referentie: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc is gereedschap voor infrastructuur en geen PCI-gecertificeerde dienst. De isolatie per repository en de versleuteling kunnen het aantal systemen dat kaarthoudergegevens bevat beperken. Het bepalen van de scope, het bewijs en de beoordeling blijven het werk van de organisatie met haar beoordelaar.

## Koppeling met de eisen

| Eis | Mogelijkheid van Rediacc |
|-------------|--------------------|
| Req 1, netwerkbeveiliging | Elke repository draait in een eigen Docker-daemon en netwerk, en containers van verschillende repository's communiceren niet met elkaar. |
| Req 2, veilige configuraties | De lifecycle-hooks in de Rediaccfile maken de configuratie reproduceerbaar. De versleutelingsgegevens worden willekeurig gegenereerd. |
| Req 3, opgeslagen accountgegevens beschermen | Elke repository is in rust versleuteld met een eigen sleutel. |
| Req 4, gegevens tijdens transport beschermen | Bewerkingen op afstand verlopen via SSH, en back-ups verzenden versleutelde volumes. |
| Req 6, veilige ontwikkeling | Een fork geeft een testomgeving zonder verbinding met productie. Een fork bevat nog steeds productiegegevens, dus schoon die op of beschouw de fork als binnen de scope. |
| Req 7, toegang beperken | Toegang tot één repository geeft geen toegang tot een andere. Authenticatie met SSH-sleutels. |
| Req 8, identificeren en authenticeren | SSH-sleutels, API-tokens met beperkt bereik en IP-binding, optionele tweefactorauthenticatie. |
| Req 9, fysieke toegang | De klant beheert de machines. Versleutelde volumes zijn zonder de schijfsleutels niet leesbaar. |
| Req 10, loggen en bewaken | Het auditlogboek registreert authenticatie, API-tokens, configuratieopslag, licenties en machinebewerkingen, te filteren op gebruiker, team, type en datum, met JSON-export. |
| Req 12.8, externe providers | Rediacc verwerkt geen gegevens in repository's, behalve gehoste back-ups, die het versleuteld opslaat, en wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat lezen wanneer de organisatie ze gebruikt. |

## Netwerksegmentatie

Isolatie is de standaard voor elke repository, niet een set firewallregels die u moet onderhouden. Een repository die betalingen verwerkt heeft een eigen Docker-daemon en netwerk, gescheiden van andere applicaties op dezelfde machine.

Of deze segmentatie voor een bepaalde omgeving met kaarthoudergegevens aan Req 1 voldoet, bepaalt de beoordelaar. Maatregelen op hostniveau, de eigen firewall van de machine en de toegang tot de machine vallen buiten de grens van de repository.

## Scope

Self-hosting kan de scope op deze manieren verkleinen:

- Er zit geen cloudprovider in de stroom van kaarthoudergegevens via Rediacc.
- De versleutelingsgegevens worden in de configuratie van de klant bewaard.
- De klant beheert de fysieke beveiliging.

De accountdienst van Rediacc verwerkt account- en licentiegegevens, niet de inhoud van repository's. Zet geen kaarthoudergegevens in vermeldingen in de configuratieopslag, namen van repository's of tags.

## Gerelateerd

- [Wat naleving werkelijk vraagt](/nl/docs/legal-overview)
- [Architectuur](/nl/docs/architecture)
- [Accountbeveiliging](/nl/docs/account-security)
