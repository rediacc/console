---
title: "Licentieketen en delegatie"
description: "Hoe Rediacc manipulatie van de licentie-uitgifte zichtbaar maakt en hoe gedelegeerd ondertekenen werkt bij on-premise-deployments."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: nl
sourceHash: "b022967ff67ec012"
---

# Licentieketen en delegatie

Elke licentie die een accountserver uitgeeft, wordt vastgelegd in een grootboek waaraan alleen kan worden toegevoegd, en elke vermelding is cryptografisch gekoppeld aan de vorige. Manipulatie, hergebruik en het delen van licenties worden op de machine zelf zichtbaar. On-premise-deployments breiden dit uit met een delegatiecertificaat, waarmee een lokale server licenties kan ondertekenen binnen de grenzen van een abonnement.

## Waartegen de keten beschermt

- **Overgeslagen of herschikte vermeldingen.** Volgnummers lopen per abonnement altijd op.
- **Gewijzigde geschiedenis.** Elke vermelding is gebonden aan alle vermeldingen ervoor, dus wie een oude licentie wijzigt, maakt alle volgende ongeldig.
- **Terugdraaien van de server.** De Rediacc-agent op elke server onthoudt per repository het hoogste volgnummer dat hij heeft gezien, zodat een server die teruggaat in de tijd wordt geweigerd.

Een machine weigert een licentie die een van deze controles niet doorstaat en meldt de reden. Het opnieuw valideren van de al geïnstalleerde licentie wordt geaccepteerd, dus repository's starten elke keer normaal.

## Wat een machine controleert

| Controle | Als die mislukt |
|---|---|
| De handtekening is geldig | De licentie is vervalst of gewijzigd |
| Het volgnummer is niet lager dan het laatst geziene | De server heeft de keten teruggedraaid |
| Een herhaald volgnummer heeft dezelfde ketenhash | Een gesplitste keten heeft een nummer hergebruikt |
| De ketenhash komt overeen met de inhoud van de licentie | Een vermelding in de keten is gewijzigd |

Alleen bewerkingen die op het volledige niveau valideren, lezen de vastgelegde status van de keten of schuiven die op. Het starten van een repository verplaatst die nooit. Zie [Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations).

## Hoe een licentie wordt uitgegeven en verlengd

Het werkstation vraagt geauthenticeerd een licentie aan, en de server ondertekent die met het volgende volgnummer. De verlenging loopt vanaf de machine, die geen inloggegevens van het account bewaart: de geïnstalleerde licentie zelf is het bewijs van recht. Een verlenging behoudt de identiteit van de repository en krijgt nieuwe geldigheidsperioden. Een verlenging wordt nooit geweigerd vanwege het aantal machines. Een nieuwe licentie kan wel worden geweigerd. Zie [Licenties verlengen op machines](/nl/docs/subscription-licensing-renewal).

Een verlenging kan met een van deze codes worden geweigerd. Bij een weigering blijft de geïnstalleerde licentie ongemoeid.

| Code | Betekenis |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | De handtekening of ketenhash komt niet overeen met de registratie op de server |
| `INVALID_LICENSE_PAYLOAD` | De licentie is niet correct opgebouwd |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Het bijgevoegde delegatiecertificaat is afgekeurd, verlopen of ingetrokken |
| `LICENSE_IDENTITY_MISMATCH` | De licentie hoort bij een andere machine en de respijtperiode van 40 dagen is voorbij |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Het abonnement vraagt aandacht |
| `MACHINE_REMOVED` | De machine is uit het account verwijderd. Zie [Waarom een verlenging wordt geweigerd](/nl/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | De repository hoort bij een ander abonnement |
| `LICENSE_RENEWAL_FAILED` | Elke andere mislukking |

## Delegatie voor on-premise
<!-- proof: delegated-key, one-active -->

Een on-premise-server ondertekent licenties met een eigen sleutel, gemachtigd door een delegatiecertificaat van de bovenliggende accountserver. De Rediacc-agent controleert beide niveaus: eerst het certificaat aan de hand van de sleutel van Rediacc, daarna de licentie aan de hand van het certificaat. Een machine weigert een licentie die het abonnement, de repositorygrootte of het totale aantal uitgiften in het certificaat overschrijdt, of die wordt gebruikt nadat het certificaat is verlopen. De on-premise-server zelf telt de machines en de maandelijkse uitgiften. Elk abonnement heeft één actief certificaat, en klanten beheren het in het portaal op **/account/delegation-certs**.

De geldigheid, de standaardwaarden per abonnement, de handhaving van één actief certificaat en de werkwijze in het portaal staan in [Delegatiecertificaten](/nl/docs/license-chain-delegation). Offline verlengen, het herkennen van splitsingen en audits staan in [Verlengen en auditen zonder netwerkverbinding](/nl/docs/license-chain-air-gapped).

## Gerelateerd

- [Delegatiecertificaten](/nl/docs/license-chain-delegation)
- [Verlengen en auditen zonder netwerkverbinding](/nl/docs/license-chain-air-gapped)
- [On-premise-installatie](/nl/docs/on-premise)
- [Abonnement en licenties](/nl/docs/subscription-licensing)
- [Releasekanalen](/nl/docs/release-channels)
