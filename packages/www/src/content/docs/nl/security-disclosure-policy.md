---
title: "Beleid voor het melden van kwetsbaarheden"
description: "Hoe u een beveiligingskwetsbaarheid in Rediacc meldt: reikwijdte, veilige haven, de manier van melden en de reactietijden die u kunt verwachten."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: nl
sourceHash: "4ffe6edec047bdfd"
---

Rediacc is blij met meldingen van beveiligingskwetsbaarheden in zijn producten en diensten. Dit beleid beschrijft wat binnen de reikwijdte valt, hoe u meldt en wat een melder kan verwachten. Het machineleesbare contactbestand staat op `/.well-known/security.txt` (RFC 9116).

## Reikwijdte

Binnen de reikwijdte:

- De `rdc`-CLI en de Rediacc-agent op de server.
- De accountserver, het webportaal en de API ervan.
- De websites van Rediacc onder `rediacc.com` en `rediacc.cloud`.
- Releaseartefacten: binaire bestanden, containerimages en installatieprogramma's.

Buiten de reikwijdte:

- Bevindingen waarvoor fysieke toegang tot een machine nodig is, of een endpoint dat de melder al beheerst.
- Denial of service door volume, spam en social engineering van medewerkers.
- Rapporten van geautomatiseerde scanners zonder aangetoonde gevolgen.
- Kwetsbaarheden in software van derden die Rediacc ongewijzigd verspreidt. Die horen bij het upstreamproject; een kopie is hier welkom.

## Hoe u meldt

Stuur de melding naar [security@rediacc.com](mailto:security@rediacc.com), indien mogelijk in het Engels, met:

1. Het getroffen product en de versie, of de URL.
2. De stappen om het te reproduceren, of een proof of concept.
3. De verwachte gevolgen.
4. Of het probleem al openbaar is of wordt misbruikt.
5. Een contactadres, en of u vermeld wilt worden.

Echte klantgegevens horen niet in de melding: een minimaal bewijs van toegang is genoeg.

## Veilige haven

Rediacc zal geen juridische stappen ondernemen of ondersteunen tegen een melder die te goeder trouw handelt. Dat betekent dat de melder:

- Alleen eigen accounts, machines en gegevens test, of middelen die van Rediacc zijn.
- Stopt zodra het probleem is aangetoond, zonder gegevens van anderen te lezen, te wijzigen, te kopiëren of te verwijderen.
- De dienst voor andere gebruikers niet verslechtert.
- Snel meldt en de details tot de datum van openbaarmaking vertrouwelijk houdt.

Werk binnen deze grenzen wordt als toegestaan beschouwd, en Rediacc zegt dat ook tegen een derde die ernaar vraagt.

## Reactietijden

| Stap | Streeftermijn |
|---|---|
| Ontvangstbevestiging | 2 werkdagen |
| Eerste beoordeling, met ernstniveau | 5 werkdagen |
| Statusupdates zolang de melding openstaat | Minstens elke 14 dagen |
| Oplossing of beperkende maatregel, kritiek probleem | 14 dagen na de beoordeling |
| Oplossing of beperkende maatregel, andere bevestigde problemen | 90 dagen na de beoordeling |

Als een melding meer tijd vraagt, krijgt de melder uitleg en een nieuwe datum.

## Gecoördineerde openbaarmaking

De details worden samen met de oplossing gepubliceerd, normaal binnen 90 dagen na de eerste beoordeling. Een melder die eerder of later wil publiceren, noemt een datum, en beide partijen spreken er een af. Een kwetsbaarheid die al in het wild wordt misbruikt, wordt als incident behandeld ([Reactie op beveiligingsincidenten](/nl/docs/security-incident-response)).

## Vermelding

Een bevestigde melding wordt in de releaseopmerkingen of het beveiligingsadvies vermeld onder de naam of het pseudoniem dat de melder kiest. Rediacc heeft geen betaald bountyprogramma.

## Gerelateerd

- [Reactie op beveiligingsincidenten](/nl/docs/security-incident-response)
- [Accountbeveiliging en API](/nl/docs/account-security)
