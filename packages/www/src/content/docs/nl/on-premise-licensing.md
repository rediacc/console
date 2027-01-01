---
title: "Licenties voor on-premise"
description: "Hoe een on-premise-server een licentie krijgt met een delegatiecertificaat, en hoe u het toepast, verlengt en problemen oplost."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: nl
sourceHash: "1b2e28f4417b433d"
---

# Licenties voor on-premise

Een on-premise-server geeft lokaal licenties uit op basis van een delegatiecertificaat dat de bovenliggende accountserver heeft ondertekend. Het certificaat machtigt de eigen ondertekensleutel van de server en houdt die binnen de limieten van het abonnement. Het cryptografische ontwerp staat in [Licentieketen en delegatie](/nl/docs/license-chain). Deze pagina behandelt het beheer.

## Eén abonnement, één installatie

Een abonnement heeft hoogstens één actief delegatiecertificaat. Elke installatie bewaakt haar limieten met haar eigen lokale grootboek, dus een tweede certificaat zou het quotum vermenigvuldigen zonder mogelijkheid om dat te verrekenen. Aparte omgevingen zoals staging, disaster recovery of een andere regio hebben elk een eigen abonnement nodig. Een tweede actief certificaat aanmaken wordt geweigerd. De melding noemt het bestaande certificaat en de keuze tussen verlengen (de keten blijft behouden) of intrekken en opnieuw aanmaken (de keten wordt gereset).

## Hoe de server het certificaat krijgt

De installatie genereert de ondertekensleutels op de machine, en het ingelogde account geeft een certificaat uit voor precies die sleutel. Voor de installatie is een login nodig die delegatiecertificaten mag uitgeven. Bij een oudere login of een lid zonder dat recht verschijnt de melding om `rdc auth login` opnieuw uit te voeren als eigenaar of beheerder met 2FA. Certificaten kunt u ook in het portaal aanmaken onder **Certificaten**. Zie [On-premise offline en de CLI](/nl/docs/on-premise-offline) voor machines zonder verbinding met de accountserver.

## Een certificaat vervangen of verlengen

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

De opdracht geeft het certificaat aan de draaiende server, die het controleert en antwoordt. Een server met uitgaand HTTPS-verkeer naar de accountserver verlengt automatisch als de vervaldatum nadert, met een token dat alleen voor verlenging dient en bij de installatie is aangemaakt. Na een mislukte verlenging blijft het huidige certificaat geldig tot het verloopt en wordt het later opnieuw geprobeerd.

## Wanneer een certificaat wordt geweigerd
<!-- proof: cert-at-boot, no-signing-without-cert, free-tier-relay -->

De server weigert bij het opstarten een certificaat dat niet correct is opgebouwd, voor een andere sleutel is uitgegeven of niet door Rediacc is ondertekend. De server legt het dan terzijde, blijft draaien en ondertekent geen licenties: een aanvraag daarvoor krijgt als antwoord 503 `DELEGATION_CERT_REFUSED`, en `rdc server status` toont `cert REFUSED (reason)`. De status toont ook het gratis niveau, maar in die toestand kan de server aanvragen voor gratis licenties alleen doorsturen naar Rediacc, waarvoor een internetverbinding nodig is. Voer `rdc server cert apply` uit met een geldig certificaat om dit te herstellen.

Een verlopen certificaat blijft geladen, maar de server ondertekent er geen licenties meer mee. Een aanvraag daarvoor krijgt als antwoord 503 `DELEGATION_CERT_EXPIRED`. De machines weigeren ook de licenties die eerder onder hetzelfde certificaat zijn uitgegeven. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` en geplande back-ups stoppen totdat een geldig certificaat is toegepast en de licenties zijn verlengd. `repo up`, `repo exec`, `repo down` en autostart na een herstart werken nog, en draaiende diensten gaan door.

| Reden | Oorzaak |
|---|---|
| `malformed` | Het bestand is geen geldig certificaat |
| `bad-signature` | Niet ondertekend door de geconfigureerde bovenliggende sleutel |
| `wrong-key` | Uitgegeven voor een andere sleutel dan die van deze server |
| `expired` | De geldigheid is al verstreken |
| `not-newer` | Niet nieuwer dan het geldende certificaat |
| `other-subscription` | Hoort bij een ander abonnement |
| `chain-ahead`, `chain-fork` | Komt niet overeen met het lokale uitgiftegrootboek van de server |
| `no-upstream-key` | De server heeft geen bovenliggende sleutel om mee te controleren |

## Beveiligingseigenschappen

Het delegatiemodel beschermt tegen vervalste licenties (de server ondertekent alleen binnen de grenzen van het abonnement), het delen van certificaten tussen deployments (een verlengd certificaat past alleen op de keten van de server die erom vroeg), het omzeilen van quota met meerdere installaties (één certificaat per abonnement) en het terugdraaien van de keten. Het verlengingstoken geeft alleen recht op verlenging.

Het beschermt niet tegen een uitgelekte privésleutel van de on-premise-server, waarmee licenties kunnen worden ondertekend tot het certificaat verloopt. Trek het certificaat in, geef een nieuw certificaat uit voor een nieuwe sleutel en beschouw licenties die met de oude sleutel zijn ondertekend als verdacht. De bovenliggende hoofdsleutel is de basis van het vertrouwen.

## Gerelateerd

- [On-premise-installatie](/nl/docs/on-premise)
- [On-premise offline en de CLI](/nl/docs/on-premise-offline)
- [Licentieketen en delegatie](/nl/docs/license-chain)
- [Abonnement en licenties](/nl/docs/subscription-licensing)
