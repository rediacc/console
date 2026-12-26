---
title: Partnerportaal
description: De pagina's voor resellerpartners, het verwijzingsprogramma, het gedeelte voor handelsagenten, inkomsten en het klassement.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: nl
sourceHash: "4b54a5a125460a9c"
---

# Partnerportaal

Het partnerportaal is het deel van het webportaal voor leden van het Rediacc-partnerprogramma, onder **/account/partner**. Het gaat over deelnemen aan het programma, gecertificeerd worden, klanten en testlicenties beheren, en deals registreren en offertes opstellen. Wie zowel bij het programma als bij een gewoon account hoort, kiest er bij het inloggen een en kan in de zijbalk wisselen. Een account buiten het programma ziet een melding dat partnertoegang nodig is. Klanten, deals en offertes worden beschreven in [Partnerklanten, deals en offertes](/nl/docs/partner-portal-customers).

Het verwijzingsprogramma en de rol van handelsagent hebben eigen pagina's onder **/account/partner-program**, beschreven vanaf [Deelnemen aan het verwijzingsprogramma](#join-the-referral-program). Deze pagina's verschijnen wanneer het programma open is.

## Deelnemen aan het programma

1. Open de link in de uitnodigingsmail. Die leidt naar **/account/partner/invite/accept**.
2. Met de link sluit u zich aan bij de partnerorganisatie en gaat u verder naar het portaal.

Een link zonder token, een verlopen link of een al gebruikte link toont een uitleg. Een partnerbeheerder kan een nieuwe uitnodiging sturen. Deze uitnodiging hoort bij het resellerprogramma. Aan het verwijzingsprogramma neemt u deel binnen het portaal.

## Dashboard, team en profiel

| Pagina | Pad | Gebruik |
|---|---|---|
| Dashboard | `/account/partner` | Voortgang in het niveau met de vereisten van het volgende niveau, een waarschuwing wanneer certificaten binnen 30 dagen verlopen, recente deals, prestaties en de oefenreeks |
| Team | `/account/partner/team` | Leden en openstaande uitnodigingen. Partnerbeheerders kunnen met **Lid uitnodigen** iemand uitnodigen via het zakelijke e-mailadres, een lid **Verwijderen** en een uitnodiging **Annuleren**. Andere leden zien alleen de lijst |
| Openbaar profiel | `/account/partner/profile` | De vermelding in de openbare gids Vind een partner. Vermelding is vrijwillig. De velden zijn weergavenaam, beschrijving, logo-URL, landen, talen en diensten. **Vermelding opslaan** bewaart ze |
| Overeenkomst | `/account/partner/agreement` | De resellerovereenkomst in het Engels en Duits, om te lezen, te ondertekenen en te downloaden. De pagina verschijnt zodra Rediacc die heeft opengesteld. Alleen de eigenaar of een beheerder van de organisatie kan ondertekenen, en zonder handtekening wordt niets stopgezet |

Een beheerder keurt elke vermelding goed, en na een wijziging van een openbaar veld moet ze opnieuw worden goedgekeurd. Alleen een partnerbeheerder kan bewerken.

## Gecertificeerd worden

1. Open **/account/partner/study**. Drie trajecten (verkoop, techniek en clustering) zijn reeksen modules.
2. Open een module. De les bevat interactieve activiteiten, en **Als voltooid markeren** wordt beschikbaar nadat elke activiteit is geprobeerd.
3. Zijn de modules van een traject klaar, dan is **Examen doen** de volgende stap.
4. Open **/account/partner/exam/:track** en kies **Examen starten**. Het examen heeft 20 vragen in 30 minuten. Met **Examen inleveren** wordt het beoordeeld.
5. Met een score van 10 of meer bent u geslaagd en krijgt u een standaardcertificaat. Een score van 17 of meer levert het Pro-certificaat op. Na een onvoldoende raadt het resultaat modules aan om opnieuw door te nemen.

De dagelijkse oefening op **/account/partner/drill** bestaat uit vijf vragen per dag zonder tijdslimiet. Een fout antwoord kost niets, elk antwoord toont een uitleg en het overzicht toont uw huidige en langste reeks.

## Certificaten

De pagina op **/account/partner/certificates** toont de certificaten met nummer, houder, traject, datums en status. **Pdf downloaden** slaat er een op, en **Verificatielink kopiëren** geeft een link die iedereen kan openen. De verlengingsdatums bepalen de waarschuwingen op het dashboard.

De openbare pagina op **/account/verify** controleert een certificaatnummer, en **/account/verify/:certificateNumber** opent direct het resultaat. Inloggen is niet nodig. De pagina toont de houder, het traject, het programma, de status en de datums, of meldt dat het nummer niet is gevonden.

## Verkoopondersteuning

Het overzicht op **/account/partner/enablement** bundelt gesprekspunten en handleidingen: wat Rediacc is, een elevator pitch, de kernmogelijkheden, een leidraad voor het eerste gesprek, omgaan met bezwaren, positionering tegenover concurrenten, een keuzehulp voor oplossingen, product tegenover diensten en een uitleg van de prijzen. Elk onderwerp opent op **/account/partner/enablement/:slug**.

## Deelnemen aan het verwijzingsprogramma
<!-- proof: join-steps, join-page, join-sign -->

Wanneer het programma open is, kan een organisatie verwijzingspartner worden op **/account/partner-program/join**. Alleen een eigenaar of beheerder van de organisatie kan een aanvraag doen. De pagina leidt door vijf stappen:

1. **Land**: waar het bedrijf is geregistreerd en vanuit welk land het werk als partner hoofdzakelijk wordt gedaan, en het soort bedrijf, zelfstandige of vennootschap. Beide landen moeten open zijn. De pagina meldt wanneer een land dat niet is, en dan wordt niets opgeslagen. Sommige landen vragen om een bevestiging of een registernummer. De pagina toont wat daar geldt, en de antwoorden worden onderdeel van de overeenkomst.
2. **Bedrijf**: naam, website en een btw-nummer of een registratienummer.
3. **Uw vergoeding**: de vergoedingstabel, de bonus, de grens en de regels op één pagina, met de geldende bedragen.
4. **Regels**: vijf korte vragen die u zo vaak als nodig kunt proberen.
5. **Overeenkomst**: naam, functie en een bevestiging dat u tekenbevoegd bent. Het portaal kan eerst om een identiteitscontrole vragen.

De overeenkomst heeft een Engelse en een Duitse tekst, en met een schakelaar toont u de ene of de andere. Beide worden samen ondertekend, en één pdf bevat beide. De Engelse tekst geldt. Waar de Duitse tekst gunstiger is voor de partner, mag de partner zich daarop beroepen. Naast de handtekening staat één vraag die geen deel uitmaakt van de overeenkomst: of het [klassement](#leaderboard-and-leaving-it) een naam mag tonen. Er is vooraf niets gekozen, en ondertekenen kan zowel met Ja als met Nee.

Soms moet een aanvraag wachten, bijvoorbeeld op een beoordeling door een mens, op een vrije partnerplaats of op een btw-controle. De pagina noemt de reden en de volgende stap. Een afgewezen aanvraag toont wat de beoordelaar heeft geschreven en wanneer een nieuwe aanvraag mogelijk is. Na het ondertekenen toont een welkomstpagina de persoonlijke link en code en biedt ze de ondertekende overeenkomst aan. Een partner van wie de overeenkomst is beëindigd, kan vanaf de startpagina opnieuw deelnemen. De controles worden opnieuw uitgevoerd, en wanneer Rediacc de eerdere overeenkomst had beëindigd of de geschiedenis ervan bekeken moet worden, beslist eerst een mens.

## Startpagina voor verwijzingen en link
<!-- proof: referral-home, partner-questions, code-entry -->

De pagina op **/account/partner-program** is de startpagina van een verwijzingspartner. Ze toont de persoonlijke link en code met kopieerknoppen, en een kant-en-klaar bericht dat openlijk zegt dat de afzender wordt betaald. Een partner zegt dit overal waar de link of code wordt gedeeld, en stuurt geen ongevraagde e-mails en voert geen ongevraagde telefoongesprekken. Alleen een eigenaar of beheerder van de organisatie ziet deze pagina. De vergoedingen, de opzegging en de uitbetalingsregels komen uit de ondertekende versie van de overeenkomst, dus nieuwe bedragen gelden voor een partner pas na een nieuwe handtekening. Een banner vraagt om die handtekening, en ondertekende exemplaren kunnen hier worden gedownload.

Een bedrijf telt mee wanneer het zich via de link registreert, of de code invoert op zijn abonnementspagina. De code wordt geaccepteerd binnen de periode die het portaal daar toont, gerekend vanaf de eerste registratie van dat bedrijf, en alleen vóór de eerste betaling. Een bedrijf telt als één klant, ook met meerdere accounts, bijvoorbeeld met dezelfde eigenaar, hetzelfde zakelijke e-maildomein of hetzelfde btw-nummer. Brengen twee partners hetzelfde bedrijf aan, dan telt de eerste introductie. De klant ziet een melding met de naam van de partner. De lijst met introducties toont een status en de vergoeding tot nu toe, zonder privégegevens van de klant.

| Status | Betekenis |
|---|---|
| Geregistreerd | De klant heeft een account. Er is nog niets verdiend |
| Gekocht | Er is een bestelling. De vergoeding volgt de betaling |
| Betaalt | De klant betaalt in delen, en de vergoeding groeit met elke betaling |
| Betaald | De klant heeft betaald |
| Telt niet mee | Geen vergoeding. De regel noemt de reden, bijvoorbeeld dat een andere partner eerder was |

Een gepauzeerd of beëindigd partneraccount behoudt zijn lijst, en de pagina vermeldt wat dat voor de link betekent.

Sommige introducties kunnen geen vergoeding opleveren, omdat de partner ook een plicht heeft tegenover de klant. Vóór de eerste betaling stelt de pagina daarom een paar vragen, bijvoorbeeld of de partner voor een klant over de aankoop beslist of de klant tegen betaling daarover adviseert. Een ja is geen beschuldiging. Een mens bekijkt het en bespreekt het met de partner. De antwoorden kunnen opnieuw worden gegeven wanneer er iets verandert. Eenmaal per jaar vraagt de pagina ook of het grootste deel van het bedrijfsinkomen van Rediacc komt. Door dat antwoord gaat geen vergoeding verloren.

## Inkomsten en afrekeningen
<!-- proof: earnings-page, statement-view, own-invoices -->

De pagina op **/account/partner-program/earnings** toont wat is verdiend, wat op de volgende afrekening komt, wat wordt overgedragen en wat is betaald, met de datum van de volgende afrekening. Er is elke maand één afrekening, en het geld komt uiterlijk op de laatste dag van de volgende maand. Elke afrekening kan worden bekeken of als pdf gedownload, en een correctie staat erin met de reden.

De vergoedingen worden in Amerikaanse dollars berekend en in euro's betaald. De afrekening gebruikt de laatste koers van de Europese Centrale Bank vóór de datum van de afrekening. Daarna verandert het bedrag in euro's niet meer.

Voor een verwijzingspartner wordt een bedrag onder de kleinste uitbetaling die op de pagina staat, overgedragen. Het gaat niet verloren. Het wordt ten minste eenmaal per jaar betaald, met de afrekening van december, of met de volgende afrekening wanneer de partner er op de pagina om vraagt. Voor een handelsagent is er geen kleinste bedrag.

Krijgt een klant geld terug, dan kan de vergoeding van een verwijzingspartner lager uitvallen. Voor één klant is ze nooit meer dan een vast deel van het geld dat Rediacc houdt. De overeenkomst noemt dit deel, en een kleine terugbetaling verandert vaak niets. De afrekening toont wat is ontvangen, teruggegeven en gehouden, en hoe hoog de vergoeding dan hoogstens kan zijn. De commissie van een handelsagent is alleen lager wanneer de reden voor de terugbetaling niet bij Rediacc lag.

Elke afrekening is ook de factuur, tenzij de partner op de pagina Inkomsten kiest om eigen facturen te sturen. Vanaf de volgende afrekening stuurt de partner dan een factuur als pdf naar contact@rediacc.com en vult het nummer daarvan in op de pagina van de afrekening. De betaling wacht op dat nummer.

**Er klopt iets niet** op een afrekening stuurt een kort bericht naar een mens, tot de datum die daar staat, ook na de betaling. De betaling van het bedrag op de afrekening wordt er niet door tegengehouden. Alleen het deel waarover de vraag gaat, wacht op het antwoord.

**Bezwaar tegen de factuur** is iets anders, en voor een verkeerd bedrag is het niet nodig. De wet staat een partner toe bezwaar te maken tegen de afrekening als factuur. Het document is dan meteen geen factuur meer, en de pagina kan dit niet terugdraaien. Het bedrag wordt toch betaald. De partner maakt een eigen factuur en vult het nummer ervan in op de pagina van de afrekening.

## Belasting- en uitbetalingsgegevens
<!-- proof: tax-card, tax-save -->

Een kaart op de pagina Inkomsten bevat de juridische naam, het adres en het land, een btw-identificatienummer of fiscaal nummer, of btw wordt berekend, de rekeninghouder, de IBAN en eventueel een BIC. Voor een uitbetaling moeten deze gegevens volledig zijn. Opslaan vraagt om een identiteitscontrole. Daarna worden alleen de laatste vier tekens van het fiscale nummer en de IBAN getoond, en een leeg gelaten veld behoudt de opgeslagen waarde. Elke wijziging van de bankrekening of de rekeninghouder stuurt ook een e-mail naar de eigenaren en beheerders van de organisatie.

De bankrekening moet op naam van de partner zelf of van zijn bedrijf staan. Een rekening op een andere naam wordt eerst door een medewerker van Rediacc bekeken, en de partner krijgt een e-mail. Het geld blijft van de partner. De eerste betaling naar een nieuwe rekening wacht ten minste twee en ten hoogste zeven dagen, en Rediacc belt de partner voordat de betaling wordt verstuurd. Dit beschermt het geld van de partner.

## Calculator
<!-- proof: calculator-page, calculator-top-fee -->

De pagina op **/account/partner-program/calculator** toont wat een bestelling oplevert. U vult het abonnement, het aantal licenties, maandelijkse of jaarlijkse facturering en eventueel een korting in. Het resultaat toont de prijs voor het eerste jaar, de vergoeding en het meeste dat de bestelling kan opleveren. Een verwijzingspartner ziet ook de bonusniveaus. Een partner met beide rollen kiest welke rol wordt getoond. Resellers bepalen de prijs van hun eigen offertes in de offertebouwer. Een partner die heeft ondertekend, ziet de bedragen van de ondertekende versie van de overeenkomst. Een grote bestelling van een aangebrachte klant verkoopt Rediacc rechtstreeks en die levert de hoogste vergoeding op, tenzij een reseller die klant eerst heeft geregistreerd.

## Handelsagenten
<!-- proof: agent-home, agent-active, agent-claim -->

Handelsagenten nemen deel op uitnodiging. De pagina op **/account/partner-program/agent** toont de huidige stap:

1. Dien een **aanvraag** in met het aantal medewerkers en waar dat te zien is, langs welke weg u komt (als verwijzingspartner van wie klanten hebben betaald, of als gevestigd bedrijf), de twee landen met hun vragen, de bedrijfsgegevens, een paar vragen over ervaring en referenties. Agenten zijn bedrijven met ten minste 3 medewerkers. Een kleiner bedrijf ziet de weg naar het verwijzingsprogramma, en er wordt niets opgeslagen. Een mens leest elke aanvraag.
2. Doe het [interview](#agent-interview).
3. Accepteer de uitnodiging vóór de getoonde datum door het contract te lezen en te ondertekenen. Daarna ondertekent Rediacc ook, en de pdf kan worden gedownload. De twee talen en de vraag over de naam werken zoals in het [verwijzingsprogramma](#join-the-referral-program).

Een actieve agent vindt een kaart met een persoonlijke link en code, de inkomsten, links naar de afrekeningen en de calculator, de klanten, het materiaal om te lezen vóór gesprekken met klanten en het contract. Ondertekende exemplaren kunnen worden gedownload. Eenmaal per jaar bevestigt een korte verklaring dat het werk nog steeds zelfstandig gebeurt. Een nieuwe versie van het contract wordt ter lezing en ondertekening getoond.

Soms komt een klant door het werk van een agent, maar zonder de link of code, of hebben ook anderen meegewerkt. De agent kan deze klant op dezelfde pagina melden, ook nadat het contract is beëindigd. De pagina vraagt naar de naam, het e-mailadres van het account, de dag van het eerste contact en wat de agent heeft gedaan. De agent licht de contactpersoon bij de klant in voordat hij de melding verstuurt. Een mens beslist en geeft de reden. Heeft een andere partner de klant, dan kan de agent een aandeel krijgen.

## Interview voor agenten
<!-- proof: interview-page, interview-delete -->

De pagina op **/account/partner-program/interview** is bedoeld voor een uitgenodigde kandidaat, en de agentpagina verwijst ernaar. Een welkomstpagina legt uit wat er gebeurt, en vóór de eerste vraag komt een toestemmingstekst. De antwoorden kunnen worden ingesproken of geschreven. Beide manieren gebruiken dezelfde vragen en tellen even zwaar.

In het gesprek praat een AI met de kandidaat, geen mens. Eerst is er een microfoontest, en het gesprek kan op elk moment worden gestopt en schriftelijk worden voortgezet. Een geschreven concept wordt tijdens het typen opgeslagen, en verzonden antwoorden kunnen niet worden gewijzigd.

Een medewerker van Rediacc leest de antwoorden en beslist. Er is geen score. De antwoorden worden als tekst bewaard tot de datum die op de pagina staat, en het geluid wordt niet bewaard. Op dezelfde pagina kunt u ze downloaden of verwijderen. Is er nog niet over de aanvraag beslist, dan gaat die terug naar een mens, die de kandidaat voor een nieuw interview kan uitnodigen. Na een gesprek kan de kandidaat tot de beslissing de uitgeschreven tekst lezen en aangeven wat er niet klopt.

## Opzeggen
<!-- proof: notice-card, close-blockers, close-account -->

Beide partijen kunnen een ondertekende overeenkomst beëindigen. Een eigenaar of beheerder zegt op in het portaal met **Opzeggen**, op de startpagina voor verwijzingen of de agentpagina. Het portaal toont eerst de einddatum en kan om een identiteitscontrole vragen. Een opzegging per brief of e-mail telt ook, en een medewerker van Rediacc legt die vast. Tot de einddatum gaat alles door zoals voorheen. De opzegtermijn en de regels voor de tijd na het einde staan in de overeenkomst, die als pdf beschikbaar blijft. Een handelsagent die zelf opzegt, kan een betaling bij het einde van het contract mislopen, dus lees dat onderdeel eerst.

Na het einde tellen de link en code geen nieuwe klanten meer, blijft de lijst met introducties zichtbaar en blijven verdiende vergoedingen staan. Terugkomen kan later, en soms beslist eerst een mens.

Een account kan niet worden gesloten zolang het een overeenkomst heeft, geld te goed heeft of nog een vergoeding kan verdienen aan een aangebrachte klant. Na het einde van een verwijzingsovereenkomst kan de eigenaar op die vergoedingen wachten, of ervan afzien en het account meteen sluiten. Afzien kan niet ongedaan worden gemaakt. Van de commissie van een handelsagent kan niet worden afgezien, dus dat account blijft open tot er geen commissie meer kan komen.

## Klassement en het verlaten ervan
<!-- proof: leaderboard-page, leaderboard-view -->

De pagina op **/account/partner-program/leaderboard** toont uw persoonlijke voortgang en badges. Wanneer genoeg partners deelnemen, komt er een vergelijking bij, daarna gedeelde mijlpalen en later de eerste tien partners, elk met een bandbreedte van het aantal klanten. Een naam verschijnt alleen als de partner ja heeft gezegd. Alle anderen verschijnen als “Partner”. Deze lijst start pas na een aankondiging vooraf met een voorbeeld. De pagina toont nooit geld of wie de klanten zijn.

De vraag over de naam komt bij het ondertekenen. De partner kiest de naam die wordt getoond, en die kan afwijken van de bedrijfsnaam. Het antwoord kan op elk moment op deze pagina met één klik worden gewijzigd, en het verandert niets aan de overeenkomst of de vergoeding. Een medewerker van Rediacc kan een naam intrekken, bijvoorbeeld wanneer die van een ander bedrijf is. De pagina toont dan de reden, en de partner kan een andere naam kiezen.

Met **Klassement verlaten** verdwijnt een partner uit wat anderen zien, meteen en op elk moment. Het contract en de vergoedingen blijven hetzelfde, en met **Terugkomen** doet u weer mee.

## Partnerchat
<!-- proof: partner-chat -->

Op de pagina **/account/partner-program/chat** beantwoordt een AI vragen over het product en het partnerprogramma op basis van de openbare documentatie en de verkoophandleidingen, met links naar de bronnen. De AI kan fouten maken, dus het loont om de gelinkte pagina's te controleren. Vragen werken het best in het Engels. Namen van klanten en geheimen horen niet in de chat, en de pagina vermeldt hoe de tekst wordt verwerkt. De chat is voor actieve partners.

## Aanbevelen en verdienen
<!-- proof: refer-page -->

De pagina op **/account/refer** is voor zakelijke klanten. Een actieve partner deelt in plaats daarvan de partnerlink. De pagina wordt beschreven in [Abonnement en licenties](/nl/docs/subscription-licensing#refer-and-earn).

## Gerelateerd

- [Partnerklanten, deals en offertes](/nl/docs/partner-portal-customers)
- [Partnerbeheer](/nl/docs/admin-portal-partners)
- [Abonnement en licenties](/nl/docs/subscription-licensing)
