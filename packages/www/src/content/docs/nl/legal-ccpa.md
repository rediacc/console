---
title: "Naleving van de CCPA"
description: "Hoe het self-hosted model van Rediacc aansluit op de eisen van de California Consumer Privacy Act voor de bescherming van consumentengegevens."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: nl
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

De California Consumer Privacy Act (CCPA) is een wet van de staat Californië die Californische consumenten rechten geeft over hun persoonlijke informatie, waaronder het recht om te weten welke gegevens worden verzameld, het recht om ze te laten verwijderen en het recht om zich tegen de verkoop ervan te verzetten.

Referentie: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Overzicht van de consumentenrechten

De CCPA richt zich op rechten van consumenten rond persoonlijke informatie. Rediacc is een self-hosted tool die op uw eigen infrastructuur draait, geen dienst van derden die consumentengegevens verzamelt of verkoopt. De tabel hieronder laat zien hoe Rediacc de naleving door uw organisatie ondersteunt bij elk recht uit de CCPA.

| Recht uit de CCPA | Eis | Mogelijkheid van Rediacc |
|-----------|-------------|-------------------|
| Recht om te weten (1798.100) | Categorieën en doelen van de verzamelde gegevens bekendmaken | Auditlogs leggen alle gegevenshandelingen vast. Self-hosted: uw organisatie houdt volledig zicht op welke gegevens in elke repository staan. |
| Recht op verwijdering (1798.105) | Persoonlijke informatie van de consument op verzoek verwijderen | `rdc repo delete` stopt een app en verwijdert het versleutelde volume ervan na minstens 7 dagen. Om het zonder deze wachttijd te wissen, voegt een persoon aan een terminal `--now` toe. Een fork wordt meteen verwijderd. [Wissen](/nl/docs/legal-gdpr#erasure) noemt de kopieën die blijven bestaan totdat er iets mee wordt gedaan. |
| Recht op opt-out (1798.120) | Persoonlijke informatie niet verkopen of delen | De gegevens van de repository blijven op de servers van de klant. Rediacc ontvangt ze alleen als versleutelde back-ups, als de klant de gehoste back-upopslag gebruikt, en in de vorm van wat de gehoste opdrachtdienst en de AI-chat lezen, als de klant die gebruikt. Rediacc verkoopt geen persoonlijke informatie. De configuratieopslag is aan de clientkant versleuteld, dus de server kan die niet lezen. |
| Gegevensbeveiliging (1798.150) | Redelijke beveiligingsmaatregelen nemen | AES-256-versleuteling in rust per repository, netwerkisolatie, toegang alleen via SSH, geïsoleerde Docker-daemons, auditlogging. De configuratieopslag is aan de clientkant versleuteld. |

## Status als serviceprovider

Rediacc heeft geen toegang tot de consumentengegevens in de repository's van de klant, behalve wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat lezen wanneer de klant ze gebruikt. Het IT-team van de klant beheert Rediacc op de eigen infrastructuur van de klant. Rediacc als bedrijf ontvangt wel accountgegevens, licentiegegevens en telemetrie, zoals de [Privacyverklaring](/nl/privacy-policy) vermeldt, en versleutelde configuraties en back-ups als de klant de gehoste opslag gebruikt. De gevolgen:

- Zonder de gehoste opdrachtdienst en de AI-chat verwerkt Rediacc de repositorygegevens op de machines van de klant niet
- Voor de gehoste diensten, zoals de opslag van configuraties en back-ups, de gehoste opdrachtdienst en de AI-chat, geldt de [Verwerkersovereenkomst](/nl/data-processing-agreement)
- Uw verplichtingen onder de CCPA liggen tussen uw organisatie en uw consumenten

## Gegevensinventaris

Elke Rediacc-repository is een afzonderlijke, versleutelde eenheid gegevens met een unieke GUID. U kunt precies inventariseren welke gegevens waar staan:

- `rdc machine status <machine> --repositories` toont alle repository's op een machine, met grootte en koppelstatus
- Elke repository is geïsoleerd op het niveau van bestandssysteem, netwerk en container
- De relaties tussen forks worden bijgehouden, zodat u alle kopieën van een dataset kunt vinden

De CCPA vraagt om een overzicht van gegevensstromen (data mapping). Het repositorymodel van Rediacc levert dat: één GUID per dataset, per machine op te vragen, waarbij de herkomst van forks wordt bijgehouden.
