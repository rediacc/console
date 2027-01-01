---
title: Meldingen in het portaal en e-mailmeldingen
description: De pagina Meldingen voor waarschuwingen over licenties, back-ups en het account, en de pagina Meldingsinstellingen, die bepaalt welke e-mails het portaal verstuurt.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: nl
sourceHash: "bb35d442e0f794b3"
---

# Meldingen in het portaal en e-mailmeldingen

Het portaal meldt gebeurtenissen op twee plekken. Meldingen is de lijst in het portaal met waarschuwingen over licenties, back-ups en het account. De pagina Meldingsinstellingen bepaalt welke van die gebeurtenissen ook per e-mail binnenkomen.

## Meldingen

De pagina Meldingen op **/account/notices** is bedoeld om te zien wat aandacht vraagt zonder op een e-mail te wachten: een licentie die bijna vernieuwd moet worden, een mislukte back-up, een certificaat dat bijna verloopt. Meldingen worden 180 dagen bewaard. De bel in de kop van het portaal toont het aantal ongelezen meldingen en opent de nieuwste, en **Alles bekijken** leidt naar de volledige pagina.

Belangrijkste acties:

- **Gelezen** markeert één melding als gelezen. **Alles gelezen** bij de bel doet dat voor alle meldingen.
- **Negeren** haalt een melding uit de lijst.
- **Details tonen** klapt een melding open die meerdere repository's of licenties groepeert. Namen van repository's verschijnen zodra de configuratieopslag is ontgrendeld; tot die tijd toont elk item de eerste 8 tekens van zijn GUID.
- **Tijdlijn openen** verschijnt bij een melding over een forensische afwijking en springt naar de tijdlijn van de betrokken repository.
- **Volgende** bladert verder terug in de geschiedenis.

Een licentiemelding toont elke licentie met de datum waarvóór ze moet worden vernieuwd en de datum waarop ze definitief verloopt. `rdc plan status` toont voor elke licentie de exacte opdracht om die te verlengen. Een licentie waarvan de repository niet meer bestaat, verwijdert u met `rdc plan retire <guid>` of met **Negeren** op de pagina Abonnement.

### Pop-ups

Een nieuwe melding verschijnt ook als pop-up rechtsonder in het portaal, in één tabblad van de browser tegelijk. Meldingen die al bestonden vóór het eerste bezoek in een browser, verschijnen niet als pop-up.

- **Markeren als gelezen** markeert de melding als gelezen en werkt het aantal bij de bel bij.
- **Sluiten** verbergt de pop-up en laat de melding ongelezen.
- Informatie- en waarschuwingspop-ups verdwijnen na 10 seconden, met een pauze bij aanwijzen en focus. Kritieke pop-ups blijven staan totdat u er iets mee doet.
- Er worden er hoogstens drie tegelijk getoond, en een `+N more` opent de bel.

De schakelaar **Nieuwe meldingen als pop-up tonen** onder **In het portaal** op de pagina Meldingsinstellingen zet pop-ups uit. De bel verandert niet.

## Meldingsinstellingen

De pagina Meldingsinstellingen op **/account/notifications** is bedoeld om te kiezen welke e-mails het portaal verstuurt. Voorkeuren gelden per lid, en elke schakelaar werkt meteen.

De pagina heeft drie groepen:

- **Beveiliging.** Wijzigingen van wachtwoord, e-mailadres en tweefactorauthenticatie worden altijd gemeld en tonen het label **Verplicht**. Logins op een nieuw apparaat, goedkeuringen van CLI-apparaten, het aanmaken van API-tokens, vergrendelingen na mislukte inlogpogingen en ingetrokken sessies kunt u uitzetten.
- **Organisatie en product.** Geaccepteerde uitnodigingen, wijzigingen van rollen en teams, herinneringen voor het vernieuwen en verlopen van repository's, herinneringen voor licentieverlenging, de staat van back-ups, het verlopen van certificaten, testlicenties en delegatiecertificaten, en waarschuwingen over forensische afwijkingen. Een gebeurtenis wordt alleen gestuurd als de rol van het lid ze relevant maakt.
- **Nieuwsbrief.** **Abonneren** of **Afmelden** regelt productupdates en nieuwsbriefmails, los van de accountmails hierboven.
