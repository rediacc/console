---
title: "Abonnement en licenties"
description: "Hoe abonnementen, machines en repositorylicenties samenhangen, en hoe u de licentiëring vanuit de CLI controleert en vernieuwt."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: nl
sourceHash: "bbce4734116655b2"
---

# Abonnement en licenties

De licentiëring bepaalt hoeveel machines een abonnement dekt en of een repository mag worden aangemaakt, vergroot of geback-upt. Drie onderdelen werken samen. De accountserver ondertekent licenties en houdt het gebruik bij. `rdc` op het werkstation vraagt licenties aan en installeert ze via SSH op machines. De Rediacc-agent op elke machine valideert de geïnstalleerde licentie lokaal, zonder de accountserver aan te roepen.

## Twee soorten limieten

- **Licenties** dekken machines: elke licentie geldt voor maximaal 5 machines tegelijk. Een nieuwe machine is de eerste 7 dagen gratis. Zie [Machines en clusters](/nl/docs/subscription-licensing-slots).
- **Repositorylicenties** zijn ondertekende bestanden die één repository op één machine toestaan. Ze bevatten de limieten van het abonnement en een verloopdatum. Zie [Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations).

De limieten van de abonnementen komen uit één tabel in het gedeelde pakket, en een test zorgt ervoor dat de cellen voor licenties en teams op de [prijzenpagina](/nl/pricing) met dezelfde tabel overeenkomen. Enterprise wordt verkocht door een gecertificeerde partner in het land van de klant, of rechtstreeks door Rediacc.

| Abonnement | Licenties | Machines | Repositorygrootte (GB) | Serversetups per maand | Gebruikers | Repository's | CPU's per machine |
|---|---|---|---|---|---|---|---|
| Gratis licentie | 1 | Elk aantal | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 tot {{limit:PROFESSIONAL.floatingMax}} | 5 per licentie | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per licentie | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 tot {{limit:BUSINESS.floatingMax}} | 5 per licentie | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per licentie | Geen limiet | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} en meer | 5 per licentie | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per licentie | Geen limiet | Geen limiet | Geen limiet |

De repositorygrootte en het aantal serversetups per maand zijn bij Enterprise standaardwaarden die een Enterprise-offerte kan verhogen. De prijzen staan op de [prijzenpagina](/nl/pricing).

## Hoe een repositoryopdracht een licentie krijgt

1. Log in met `rdc auth login`.
2. Voer een repositoryopdracht uit, zoals `rdc repo create` of `rdc repo up`.
3. Als de benodigde licentie ontbreekt of is verlopen, vraagt `rdc` een nieuwe aan bij de accountserver.
4. `rdc` schrijft de ondertekende licentie naar de machine, die de licentie lokaal valideert voordat de bewerking verdergaat.

Vindt een eerste bewerking waarvoor een licentie nodig is er geen, dan start in een interactieve terminal de autorisatie: de CLI toont een URL, probeert de browser te openen en probeert het na goedkeuring één keer opnieuw. Niet-interactieve omgevingen wachten nooit op een browser. Zij hebben in plaats daarvan een token met beperkte rechten nodig:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Het instellen van `REDIACC_TOKEN` en `REDIACC_ACCOUNT_SERVER` in de omgeving werkt ook. Beperk de rechten van het token tot de bewerkingen die de automatisering nodig heeft. Zie [De CLI en de serveragent](/nl/docs/cli-and-server-agent) voor de verdeling tussen werkstation en server.

<a id="license-check"></a>

## Wat de licentiecontrole verzendt

`rdc` vraagt de accountserver om een licentie wanneer een app wordt aangemaakt, gekopieerd, verplaatst of hersteld. De machine verlengt die zelf, ongeveer elke 30 dagen, of ongeveer elke 4 dagen voor een kopie. De licentie zonder account wordt elke 48 uur verlengd. Apps die draaien, hebben dit contact nooit nodig.

| Verzonden | Doel | Bewaard |
|---|---|---|
| Een machinecode: een hash van het hardware-id, het systeem-id en de adressen van de netwerkkaarten | De licentie aan de machine koppelen en machines tellen | 13 maanden na het laatste gebruik |
| Het aantal CPU's | De machinegrootte van het abonnement controleren | 400 dagen |
| De id's van de app en het origineel ervan, of het een origineel of een kopie is, en de gevraagde grootte | De juiste licentie uitgeven | In de licentiegeschiedenis tot 13 maanden na de laatste licentie van de app, of zolang als de geschiedenis wanneer voor de app geen organisatie is vastgelegd. De rest 400 dagen |
| Het id van de app, opgeslagen bij de organisatie waartoe hij behoort | De eigen gegevens van de klant op elk moment herstellen en misbruik tegengaan | Zolang het account bestaat, daarna 24 maanden een controlesom van het id zonder het account. Bij een gratis licentie heeft het id geen einddatum: één zo'n licentie per app |
| Het id van de opslag | De licentie eraan koppelen | 400 dagen |
| Voor apps die niet één versleutelde schijf zijn, zoals Kubernetes: het type, de grootte, het tijdstip van wijziging en de toegangsrechten van de opslag. Anders het id van de versleutelde schijf | Een licentie opmerken die elders wordt gebruikt | Niet bewaard |
| Het ingelogde account | Weten wie erom vroeg | 400 dagen |
| Of het om nieuw werk of een herstel gaat, en van welke app | Een herstel wacht nooit | Niet bewaard |
| Of `rdc` voor een AI-agent draait | De machine wordt als die van de agent vastgelegd | Zolang als de machine |
| Bij een verlenging de huidige licentie of de datums ervan | De verlenging bewijzen en overslaan wat nog niet nodig is | Niet bewaard |
| De versie van `rdc` | Te oude versies weigeren | Niet bewaard. Bij een gratis licentie 3 jaar, samen met de aanvaarding |
| Alleen bij een gratis licentie: de aanvaarding van de Algemene voorwaarden en de verklaring over de gesloten landen | Bewijs | De aanvaarding 3 jaar, de verklaring 5 jaar vanaf het einde van het jaar waarin ze is afgelegd |

Het IP-adres wordt niet bij een licentie opgeslagen. Bij een gratis licentie wordt er 72 uur een hash met sleutel van bewaard. Het land van het adres bepaalt of daar een nieuwe licentie mogelijk is. We bewaren dat land zo lang als de verklaring. Zie [Gesloten landen](/nl/docs/installation#closed-countries).

Een licentieaanvraag bevat niet de namen van machines en apps of de inhoud van bestanden. Daarnaast schrijft `rdc` het [activiteitenlogboek](/nl/docs/account-security-activity) van de organisatie: de namen van de machine en de app, de opdracht, het resultaat en een fouttekst, die drie maanden worden bewaard. Met [een eigen accountserver](/nl/docs/on-premise) praten machines alleen met die server.

## Hoe betaalde abonnementen beginnen, worden verlengd en eindigen

Betaalde abonnementen gaan direct in en worden gefactureerd. De betaaltermijn is 14 dagen, en een account waarvan de factuur ongeveer 7 dagen daarna nog onbetaald is, gaat terug naar het abonnement waarvoor al was betaald, of anders naar een gratis abonnement. De eerste licentie van een bedrijf dat in het accountportaal een jaar bestelt en ons nog nooit een factuur heeft betaald, begint met een eerdere einddatum, die de bestelpagina noemt. Met de betaling krijgt ze de volledige looptijd vanaf de eerste dag. Er is geen proefperiode voor een betaald abonnement. Een gecertificeerde Rediacc-partner kan een testlicentie uitgeven aan een klant die Enterprise serieus overweegt: tot 30 dagen op maximaal 10 machines, één keer per klant.

Een maandabonnement wordt per factuur verlengd. De factuur voor de volgende maand komt 14 dagen voor het einde van de betaalde maand en moet uiterlijk op de laatste dag daarvan zijn betaald. Eigenaren en beheerders krijgen herinneringen per e-mail. Vanaf de vervaldatum toont het portaal hun ook wat er nog openstaat, de bankgegevens en de dag waarop het abonnement zou veranderen.

Ook het jaarabonnement van een bedrijf wordt per factuur verlengd. Een e-mail 60 dagen van tevoren noemt de prijs van het volgende jaar. De factuur komt 30 dagen voor het einde van het betaalde jaar en moet uiterlijk op de laatste dag daarvan zijn betaald. Het jaarabonnement van een particulier eindigt na het jaar: ongeveer een maand van tevoren komt er een e-mail, en vanaf dat moment kan hetzelfde abonnement opnieuw worden besteld zonder betaalde dagen te verliezen.

Wanneer de Algemene voorwaarden veranderen, blijft een betaald abonnement op de aanvaarde versie doorlopen tot het einde van de betaalde periode. De volgende periode wordt gefactureerd zodra een eigenaar of beheerder de nieuwe versie heeft aanvaard.

Het Free-abonnement (een geregistreerd account zonder kosten) is waar elk nieuw account begint, en het is de vaste ondergrens. Een account keert ernaar terug wanneer een betaald abonnement eindigt, door opzegging of een onbetaalde factuur. Draaiende repository's blijven werken nadat een abonnement eindigt. Zie [Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations) voor wat er stopt en wanneer.

De kanalen Edge en Stable hebben hetzelfde account, dezelfde abonnementen en dezelfde limieten. Zie [Releasekanalen](/nl/docs/release-channels).

## Bestellingen, prijzen en btw

De bestelpagina vraagt wie er bestelt: een bedrijf, een overheidsinstantie of een andere organisatie, of een particulier. Boven de bestelknop toont ze het abonnement, het aantal licenties, de factureringsperiode, de prijs, de btw en wanneer het abonnement wordt verlengd of eindigt. Het factuurland bepaalt de valuta: euro in de Europese Unie, IJsland, Liechtenstein, Noorwegen, Zwitserland, het Verenigd Koninkrijk, Andorra, Monaco, San Marino en Vaticaanstad, Amerikaanse dollar in alle andere landen. Waar een land meer dan één valuta heeft, bieden de bestelpagina en het menu **Locatie en taal** de keuze. De prijs komt dan uit de lijst van die valuta, en de btw volgt uit het factuurland. De valuta van een betaalde periode blijft gelijk. Facturen worden per bankoverschrijving betaald.

| Wie bestelt | Getoonde prijs | Btw op de factuur |
|---|---|---|
| Bedrijf in een ander EU-land, btw-nummer bevestigd | Zonder btw | Geen, het bedrijf geeft de btw zelf aan (btw verlegd) |
| Bedrijf buiten de EU | Zonder btw | Geen, tenzij het recht van het land of de staat daar een belasting verlangt; getoond vóór de bestelling |
| Elk ander bedrijf | Zonder btw | Erbij opgeteld, en getoond vóór de bestelling |
| Particulier in de EU | Totaalprijs met btw | Inbegrepen, en getoond op de factuur |
| Particulier buiten de EU | Totaalprijs | De belasting van dat land, waar die verschuldigd is, en getoond op de factuur |

Particuliere klanten kunnen Professional en Business bestellen, per maand of per jaar. De pagina [Waar Rediacc beschikbaar is](/nl/availability) laat per land zien wat bedrijven en particuliere klanten kunnen bestellen, en waarom iets nog niet mogelijk is. Enterprise, offertes, AI-credits, onderhoudsregels en betaalde diensten zijn alleen voor bedrijven en andere organisaties. De [prijzenpagina](/nl/pricing) toont de totaalprijs voor elk EU-land onder **Particulier (met btw)**. De prijzen voor bedrijven op die pagina zijn zonder btw.

Meer licenties, of een overstap van Professional naar Business, gaan direct in. Alleen het verschil voor de resterende dagen van de betaalde periode wordt gefactureerd, en het einde van de periode blijft gelijk. Als die factuur onbetaald blijft, wordt alleen de wijziging teruggedraaid en loopt het betaalde abonnement door. Een overstap van maandelijkse naar jaarlijkse facturering start een nieuwe periode, en de ongebruikte dagen van de betaalde maand worden van de nieuwe factuur afgetrokken. Minder licenties is mogelijk vanaf de volgende periode, via de ondersteuning.

## Opzeggen en herroepen

Een betaald abonnement kan op elk moment worden opgezegd. Het loopt door tot het einde van de periode die al is betaald, en er wordt geen nieuwe factuur meer opgesteld. Er zijn drie manieren:

1. De eigenaar zegt op via de abonnementspagina van het portaal (**/account/subscription**). Tot de laatste dag kan de opzegging daar worden ingetrokken.
2. De pagina [Overeenkomsten hier opzeggen](/nl/cancel-contract) werkt zonder in te loggen. Elke pagina van de website linkt er onderaan naar.
3. Een e-mail aan [contact@rediacc.com](mailto:contact@rediacc.com).

Het portaal en de pagina bevestigen de ontvangst direct per e-mail, met datum en tijd. Na een verklaring op de pagina krijgt de eigenaar van het account ook een e-mail met een knop om die uit te voeren. Wordt de knop niet gebruikt, dan doet een medewerker het, en de verklaring geldt vanaf het moment waarop ze is binnengekomen.

Een particulier kan een bestelling ook binnen 14 dagen zonder opgave van redenen herroepen, in het portaal of op de pagina [Hier de overeenkomst herroepen](/nl/withdraw-contract). Betaald geld komt binnen 14 dagen per bankoverschrijving terug. Gebruiksdagen worden alleen in rekening gebracht als de klant bij de bestelling heeft gevraagd om vóór het einde van deze 14 dagen te beginnen. Het account heeft daarna het abonnement dat het vóór de bestelling had. Na een herroeping begint het volgende abonnement van dezelfde persoon wanneer de betaling ervan is binnengekomen.

## Licenties controleren en vernieuwen

Toon de abonnementsstatus, of de status van één machine:

```bash
rdc plan status
rdc plan status -m <machine>
```

Vernieuw de licentie van één repository op een machine:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

De verwijzing bij `--repo` moet in de lokale configuratie van `rdc` kunnen worden gevonden. Een repository die op de machine staat maar in de configuratie ontbreekt, wordt als fout gemeld. Voer `rdc machine status <machine> --licenses` uit voor de gegevens van de geïnstalleerde licenties, inclusief de status van de verlenging.

## Testlicenties

Het tabblad Testlicenties van de accountinstellingen (**/account/eval-licenses**) toont de testlicenties die aan de organisatie zijn uitgegeven, meestal door een Rediacc-partner die een proof of concept uitvoert. Elke regel toont de editie, de datum van uitgifte, de verloopdatum met het aantal resterende dagen en de status. **Downloaden** slaat het licentiebestand van een actieve testlicentie op en is na het verlopen uitgeschakeld. Na het verlopen stopt de licentie onherroepelijk. E-mailmeldingen volgen de voorkeur voor het verlopen van testlicenties in [Meldingen in het portaal en e-mailmeldingen](/nl/docs/portal-notifications).

## Aanbevelen en verdienen

Wanneer het programma open is, vinden zakelijke klanten **/account/refer** in het portaal. Daar staan een persoonlijke link en een korte tekst om te delen. De pagina noemt de beloning, die bestaat uit geld van een factuur af of extra repository's, en de aanbevolen persoon kan ook een beloning krijgen. De regels vermelden wanneer de beloning komt en of er een limiet is. Er is geen beloning voor eigen accounts of het eigen bedrijf van een klant, of voor iemand die door een Rediacc-partner is aangebracht. Een nieuwe aanbevolen klant kan eerst door een medewerker worden gecontroleerd.

Een bedrag dat van een factuur af gaat, werkt op twee manieren. Voor de aanbevolen klant is het een korting die de prijs vóór btw verlaagt. Voor de klant die de link heeft gedeeld, is het een beloning: de btw wordt over de volledige prijs berekend, en de beloning gaat van het totaal af. De factuur toont dit onder het totaal. De beloning is een bedrag in Amerikaanse dollars. Een factuur in euro's toont dezelfde waarde in euro's, tegen de koers van de europrijslijst. Als de factuur lager is, vervalt de rest.

Een klant die door een partner over Rediacc is geïnformeerd, kan de partnercode op de abonnementspagina invoeren. De periode die daar wordt getoond, telt vanaf de eerste registratie van het bedrijf, niet van elk account. Het is geen kortingscode.

## Gerelateerd

- [Machines en clusters](/nl/docs/subscription-licensing-slots)
- [Wat elke bewerking nodig heeft](/nl/docs/subscription-licensing-operations)
- [Licenties verlengen op machines](/nl/docs/subscription-licensing-renewal)
- [Licentieketen en delegatie](/nl/docs/license-chain)
- [On-premise-installatie](/nl/docs/on-premise)
