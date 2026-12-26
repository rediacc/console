---
title: "Naleving van HIPAA"
description: "Hoe de versleuteling en isolatie van Rediacc aansluiten op de waarborgen die HIPAA vereist voor de bescherming van gezondheidsinformatie."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: nl
sourceHash: "25d5c42c279aecac"
---

De Health Insurance Portability and Accountability Act (HIPAA) stelt Amerikaanse normen voor de beveiliging van beschermde gezondheidsinformatie (PHI) in handen van betrokken instellingen en hun zakenpartners. Volledige tekst: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc levert technische waarborgen. Voor naleving van HIPAA zijn ook beleid, risicoanalyse, training en overeenkomsten nodig die geen software biedt.

## Technische waarborgen

| Eis | Verwijzing | Mogelijkheid van Rediacc |
|-------------|-----------|--------------------|
| Toegangscontrole | 45 CFR 164.312(a) | Authenticatie met SSH-sleutels, API-tokens met beperkt bereik en IP-binding, isolatie tussen repository's. |
| Auditcontroles | 45 CFR 164.312(b) | Het auditlogboek omvat authenticatie, API-tokens, configuratieopslag, licenties en bewerkingen op machines, met beoordeling per gebruiker en per team en JSON-export. |
| Integriteit | 45 CFR 164.312(c) | Forks bewaren vóór een wijziging een kopie van de oorspronkelijke gegevens. `rdc repo admin validate` controleert de versleutelde repository, het bestandssysteem en de configuratie ervan. |
| Versleuteling | 45 CFR 164.312(a)(2)(iv) | Elke repository is in rust versleuteld met een eigen sleutel. De configuratieopslag wordt op de client versleuteld. |
| Beveiliging van verzending | 45 CFR 164.312(e) | Bewerkingen op afstand verlopen via SSH, en back-ups verzenden versleutelde volumes. |

## Administratieve en fysieke waarborgen

| Eis | Mogelijkheid van Rediacc |
|-------------|--------------------|
| Toegang van medewerkers | API-tokens met beperkt bereik en toegang per team, waarbij tokens worden ingetrokken bij verwijdering uit een team. |
| Beveiligingsincidenten | Het auditlogboek registreert wie wat heeft gedaan voor de bewerkingen die het omvat. Stroomrecords voor betaalde abonnementen, die omvang en bestemming tonen en niet de inhoud, zijn gepland en nog niet beschikbaar voor de accounts die Rediacc host. Er wordt geen HIPAA-specifiek rapport gemaakt. |
| Noodplanning | Versleutelde back-up naar meerdere bestemmingen met `rdc repo push` en `rdc repo pull`, en forks voor herstel. |
| Beveiliging van faciliteiten en apparaten | De klant beheert de machines. Een niet-aangekoppelde repository is een versleuteld volume dat zonder de schijfsleutel niet leesbaar is. |

## Overeenkomsten met zakenpartners (BAA)

De software van Rediacc draait op de infrastructuur van de klant. De gegevens van repository's gaan niet door de systemen van Rediacc, behalve bij gehoste back-ups, die zijn versleuteld met sleutels van de klant, en bij wat [de gehoste opdrachtdienst](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) en de AI-chat lezen wanneer de klant ze gebruikt. Rediacc zelf biedt geen BAA aan. Rediacc AI mag niet met gezondheidsgegevens worden gebruikt. Een BAA is doorgaans nodig met de leverancier van de infrastructuur, zoals een cloud- of colocatieprovider.

De optionele configuratieopslag synchroniseert op de client versleutelde configuraties via de accountserver van Rediacc, die ze niet kan ontsleutelen. Of de accountdienst van Rediacc een BAA nodig heeft, hangt af van wat de organisatie erin opslaat. Houd PHI uit configuratie-items, repositorynamen en tags, en laat uw situatie door een juridisch adviseur beoordelen.

## Ontwikkelkopieën

Een fork van een repository met PHI bevat PHI. De `up()`-hooks van de Rediaccfile kunnen na een fork de eigen scripts van de organisatie uitvoeren om PHI en tokens te verwijderen. Rediacc verwijdert zelf geen identificerende gegevens, dus controleer het resultaat voordat ontwikkelaars de kopie gebruiken.

## Gerelateerd

- [Wat naleving werkelijk vraagt](/nl/docs/legal-overview)
- [Configuratieopslag](/nl/docs/config-storage)
- [Beveiligingsmodel](/nl/docs/security-model)
