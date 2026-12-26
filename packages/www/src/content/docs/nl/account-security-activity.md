---
title: Activiteit, sessies en instellingen
description: Bekijk inlogsessies en accountgebeurtenissen, en beheer profiel-, wachtwoord- en tweefactorinstellingen.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: nl
sourceHash: "26539a11dfb215b1"
---

# Activiteit, sessies en instellingen

Twee pagina's in het portaal gaan over persoonlijke beveiliging: Activiteit toont wie wat deed en vanwaar, en de accountinstellingen bevatten de inloggegevens.

## Activiteit en sessies

De pagina Activiteit op **/account/activity** toont elke ingelogde sessie met het IP-adres en het apparaat.

- **Intrekken** beëindigt één sessie.
- **Andere sessies intrekken** beëindigt alle sessies behalve de huidige.

Onder de sessies staat de gebeurtenisgeschiedenis, met een filter op type, de bron en de actor van elke gebeurtenis en **Details bekijken** voor de volledige vermelding.

De geschiedenis heeft twee bereiken. Persoonlijk toont alleen de eigen gebeurtenissen van het lid. Organisatie toont eigenaren en beheerders de gebeurtenissen van alle leden, en met een bereikkeuze beperkt u dit tot het huidige team of kiest u alle teams.

`rdc` voegt zijn opdrachten op machines aan deze geschiedenis toe. Zo'n gebeurtenis bevat de namen van de machine en de app, de opdracht, het resultaat en, na een mislukking, een fouttekst. Ze wordt drie maanden bewaard. Op een [self-hosted accountserver](/nl/docs/on-premise) wordt ze even lang bewaard als de andere gebeurtenissen daar.

## Accountinstellingen

Het tabblad Account van het instellingenvenster, op **/account/settings**, bevat de inloggegevens. Een beveiligingsoverzicht toont het aantal actieve sessies en de laatste beveiligingsgebeurtenis, met een link naar Activiteit.

- **Profiel.** De bedrijfsnaam en het e-mailadres van het account. Een wijziging van het e-mailadres wordt per e-mail geverifieerd.
- **Weergavenaam.** U dient een wijziging in met een reden. Na goedkeuring door een beheerder gaat die in. Bij een openstaand of afgewezen verzoek staat de bijbehorende toelichting.
- **Wachtwoord.** Wijzig het huidige wachtwoord, of stel er een in voor een account dat alleen met inloglinks inlogt.
- **Tweefactorauthenticatie.** Schakel een authenticator-app in, of schakel die uit door een verificatiecode te bevestigen.
- **Feedbackrapporten.** Kies of foutrapporten van de CLI met de beheerders van de organisatie worden gedeeld, en of de console aanbiedt een bugrapport te sturen wanneer een probleem van Rediacc een fout veroorzaakt.

## Gerelateerd

- [Accountbeveiliging en API](/nl/docs/account-security)
- [Accountbeheer](/nl/docs/account-management)
