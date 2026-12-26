---
title: Partnerklanten, deals en offertes
description: Hoe partners klanten en testlicenties beheren, deals registreren en offertes voor klanten opstellen.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: nl
sourceHash: "8923f161751aa8d1"
---

# Partnerklanten, deals en offertes

Deze pagina's onder **/account/partner** betreffen het commerciële werk van een partner: klanten, testlicenties, geregistreerde deals en offertes.

## Klanten

De pagina op **/account/partner/customers** toont de organisaties die de partner beheert, doorzoekbaar op bedrijf of contactpersoon. Als u een adres intypt, wordt er geen account aangemaakt en geen e-mail verstuurd. De klant koppelt zich door een link te accepteren:

1. Kies **Klant toevoegen** en voer het bedrijf, de naam van een contactpersoon en eventueel een e-mailadres van die persoon in. Het e-mailadres is alleen een notitie.
2. Kopieer de link die het portaal toont en stuur die naar de klant. De link werkt één keer, tot de getoonde datum.
3. De klant opent de link, logt in met het eigen account en accepteert. Alleen de eigenaar van de organisatie van de klant kan accepteren.

De klant wordt daarna als geaccepteerd getoond in plaats van als wachtend. Zolang een klant wacht, maakt **Een nieuwe link maken** de oudere links ongeldig, en kunt u het e-mailadres van de contactpersoon noteren of corrigeren. Een klant hoort bij slechts één partner.

### Een verkeerde acceptatie ongedaan maken

Als het verkeerde account heeft geaccepteerd, opent een beheerder van de partner de klantpagina en kiest **Verkeerd account?**. De klant wacht dan opnieuw, oude links werken niet meer en er kan een nieuwe link worden verstuurd. Het portaal weigert dit zolang de klant een actieve testlicentie (trek die eerst in), een uitgegeven offerte (archiveer die eerst) of een lopende betaalde licentie (neem contact op met de ondersteuning) heeft. Neem ook contact op met de ondersteuning als een klant is gekoppeld voordat er klantlinks bestonden.

## Testlicenties
De klantpagina op **/account/partner/customers/:id** toont de contactgegevens en testlicenties. De acties hieronder vereisen een klant die heeft geaccepteerd.

- **Inloglink sturen** e-mailt de klant een link om in te loggen.
- **Testlicentie uitgeven** is bedoeld voor een klant die Enterprise serieus overweegt. De licentie loopt een gekozen aantal dagen, tot een maximum. Er is één testlicentie per klant; een licentie die per vergissing is uitgegeven, kan binnen 24 uur worden ingetrokken en daarna opnieuw worden uitgegeven. De partner heeft een limiet op het aantal dat tegelijk kan lopen.
- Elke licentie kan worden gedownload, opnieuw per e-mail verstuurd of ingetrokken. Intrekken beëindigt de toegang van de klant.

Klanten zien hun testlicentie op het tabblad Testlicenties dat in [Abonnement en licenties](/nl/docs/subscription-licensing) is beschreven.

## Deals

Door een deal te registreren wordt de marge van de partner op een verkoopkans 90 dagen beschermd zodra de deal is goedgekeurd. Gedurende die tijd kan maar één goedgekeurde registratie een klant vasthouden, en de klant wordt herkend aan het bedrijfsdomein. Een tweede registratie kan nog steeds worden ingediend. Het portaal meldt dan dat er al een goedgekeurde bestaat, en de tweede kan niet worden goedgekeurd zolang de eerste geldt.

1. Open **/account/partner/deals/new**.
2. Kies een bestaande klant of voer een nieuwe in (bedrijf en domein).
3. Voer de waarde en valuta, een verwachte sluitingsdatum die ver genoeg in de toekomst ligt, en een omschrijving in. Verlengingen kunnen niet als nieuwe deal worden geregistreerd.
4. Dien in ter goedkeuring.

De lijst op **/account/partner/deals** toont nummer, klant, waarde, status en beschermingsperiode, en is te filteren op status. Een dealpagina op **/account/partner/deals/:id** toont de omschrijving, de tijdlijn van de status, de beschermingsperiode en de gekoppelde offertes. Zolang de deal is goedgekeurd en binnen de periode valt, geldt de korting voor geregistreerde deals op gekoppelde offertes. **Gewonnen** en **Verloren** werken alleen zolang de periode openstaat.

## Offertes

De pagina op **/account/partner/offers** toont de voorstellen aan klanten met offertenummer, status en laatste wijziging. **Nieuwe offerte** vraagt een naam en een klant. Een regel kan worden geopend, gedupliceerd, gearchiveerd zodra de offerte is uitgegeven, of verwijderd zolang het een concept is.

De samensteller op **/account/partner/offers/:id** heeft de onderdelen **Opzet**, **Capaciteit** en **Functies inruilen**, een onderdeel voor elke dienst (training, ondersteuning, migratie, herstel en beveiliging), **Inbegrepen diensten** en **Korting**, en `/account/partner/offers/:id/:section` opent er een. Wijzigingen worden automatisch opgeslagen, en een geregistreerde deal koppelt u in het onderdeel **Korting**. **Offerte uitgeven** bevriest een momentopname, kent een offertenummer toe en maakt de offerte alleen-lezen.

Het voorstel op **/account/partner/offers/:id/proposal** is de weergave voor de klant. **Pdf downloaden** maakt het document om te versturen.

## Inbegrepen diensten

Bij een grote deal horen extra diensten zonder kosten: een beveiligingspakket, meer plaatsen in openbare groepstrainingen en, bij de grootste deals, 24/7-ondersteuning. Het onderdeel **Inbegrepen diensten** van de samensteller toont welke de deal heeft en wat er nog ontbreekt voor de volgende. Diensten van het Rediacc-team beginnen op de datum die in het ondertekende contract staat.

- Ze komen vanzelf. Het voorstel noemt elke dienst met de catalogusprijs en zegt wie die levert.
- De drempel telt de catalogusprijs van de deal over de hele looptijd. De eigen korting van een partner verandert daar niets aan.
- Rediacc betaalt ze en levert ze. De partner betaalt er niets voor en verdient er niets aan.
- Een groter pakket dat een inbegrepen pakket bevat, kost alleen het verschil. De partner koopt dat verschil tegen de gebruikelijke inkoopprijs.

Een partner met een geldig certificaat kan een beveiligingspakket of trainingsplaatsen voor Rediacc leveren, tegen een vaste vergoeding:

1. Geef de offerte uit, open het onderdeel **Inbegrepen diensten** en kies **Vragen om te leveren**. Beide partijen stemmen per bestelling in. Rediacc kan een partner ook vragen. Dat verzoek verschijnt op de pagina **Offertes**.
2. Zodra beide partijen hebben ingestemd, noemt het voorstel de partner als uitvoerder namens Rediacc. De partner levert binnen 90 dagen na de bestelling.
3. Nadat de klant de levering heeft bevestigd, stuurt de partner zijn factuur en voert het nummer in op de pagina **Offertes**. Rediacc betaalt binnen 30 dagen.

## Gerelateerd

- [Partnerportaal](/nl/docs/partner-portal)
- [Partnerbeheer](/nl/docs/admin-portal-partners)
