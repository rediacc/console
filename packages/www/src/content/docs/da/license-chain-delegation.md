---
title: "Delegeringscertifikater"
description: "Gyldighedsregler, grænsen på ét aktivt certifikat og fremgangsmåden i portalen for delegeringscertifikater til on-premise-installationer."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: da
sourceHash: "a3d1a527c6db0f6e"
---

# Delegeringscertifikater

Et delegeringscertifikat giver en on-premise-installation ret til at signere licenser med sin egen nøgle inden for abonnementets grænser. Organisationer, hvis maskiner kan nå Rediaccs kontoserver, har ikke brug for et. Portalsiden på **/account/delegation-certs** kan ses af alle kunder, og kun grænserne for gyldighed afhænger af planen.

## Det indeholder et certifikat

Certifikatet angiver abonnementet og har planens grænser indbygget: maskiner, størrelse på repositories og udstedelser pr. måned. Det angiver også et loft for det samlede antal udstedelser, on-premise-serverens offentlige nøgle, kædens startpunkt og gyldighedsperioden. Rediacc signerer det, så det kan ikke redigeres.

## Gyldighed

| Plan | Standardgyldighed | Loft |
|---|---|---|
| Free | 15 dage | 30 dage |
| Professional | 60 dage | 120 dage |
| Business | 90 dage | 180 dage |
| Enterprise | 120 dage | 365 dage |

Standarden gælder, når der ikke anmodes om en bestemt længde, og loftet er det længste, der kan anmodes om. Support kan sætte en individuel værdi mellem 1 og 365 dage på et abonnement. Den erstatter både standarden og loftet. Hvert certifikat er desuden begrænset til abonnementets slutdato plus 3 dages respit, så månedlige abonnementer får certifikater, der følger faktureringsperioden.

Dialogen til oprettelse viser den faktiske længde på forhånd og forklarer, hvorfor den er forkortet: planens loft, en særskilt værdi for abonnementet eller abonnementets udløb.

Installationer med automatisk fornyelse fornyer, når cirka en tredjedel af gyldigheden er tilbage, men aldrig tidligere end det konfigurerede antal dage før udløbet (14 som standard).

## Ét aktivt certifikat

Et abonnement har højst ét aktivt certifikat. Hver installation håndhæver sine kvoter ud fra sit eget lokale regnskab, så flere certifikater ville mangedoble kvoten uden mulighed for at afstemme den. Miljøer som produktion, staging og katastrofegendannelse kræver hver sit abonnement.

Opretter du endnu et certifikat, vises en dialog med to valg:

- **Forny (anbefales).** Forlænger den eksisterende kæde. Allerede udstedte licenser virker fortsat.
- **Tilbagekald og opret nyt.** Starter en ny kæde. Licenser, der er udstedt under det gamle certifikat, kan ikke længere verificeres, når dets gyldighed udløber. Brug det kun efter skift til en ny installation med en anden nøgle, eller efter at en nøgle er kompromitteret.

Der kan højst gøres 10 forsøg på oprettelse pr. abonnement inden for en løbende periode på 24 timer, mislykkede forsøg medregnet. Portalen viser, hvornår du kan prøve igen.

## Hvem kan hvad

| Handling | Ejer | Administrator | Medlem |
|---|---|---|---|
| Se liste, vise, downloade | Ja | Ja | Ja |
| Oprette, tilbagekalde, oprette token til automatisk fornyelse, behandle en fornyelse uden netadgang | Ja | Ja | Nej |

## Slå automatisk fornyelse til

`rdc server install` slår den til, når den konto, der er logget ind, udsteder certifikatet. Kommandoen opretter et token og skriver værdierne `UPSTREAM_URL` og `UPSTREAM_API_KEY` i serverens indstillinger. Portalen har ingen knap til dette token.

Tokenet udløber aldrig og giver ingen adgang til kontoen: Det kan forny certifikatet og, hvis videresendelsen af push-beskeder er slået til, sende dem. Miljøindstillingerne står i [On-premise-installation](/da/docs/on-premise).

## Relateret

- [Licenskæde og delegering](/da/docs/license-chain)
- [Fornyelse og revision uden netadgang](/da/docs/license-chain-air-gapped)
- [On-premise-installation](/da/docs/on-premise)
