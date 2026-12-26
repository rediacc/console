---
title: Partnerportalen
description: Sidorna för återförsäljare, hänvisningsprogrammet, området för säljagenter, intäkterna och topplistan.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: sv
sourceHash: "4b54a5a125460a9c"
---

# Partnerportalen

Partnerportalen är den del av webbportalen som är avsedd för medlemmar i Rediaccs partnerprogram, under **/account/partner**. Där går du med i programmet, blir certifierad, hanterar kunder och testlicenser, registrerar affärer och sätter ihop offerter. En person som både ingår i programmet och har ett vanligt konto väljer ett av dem vid inloggningen och kan byta i sidomenyn. Ett konto utanför programmet ser ett meddelande om att partneråtkomst krävs. Kunder, affärer och offerter beskrivs i [Partnerns kunder, affärer och offerter](/sv/docs/partner-portal-customers).

Hänvisningsprogrammet och rollen som säljagent har egna sidor under **/account/partner-program**, som beskrivs från [Gå med i hänvisningsprogrammet](#join-the-referral-program) och framåt. Sidorna visas när programmet är öppet.

## Gå med i programmet

1. Öppna länken i inbjudningsmejlet. Den leder till **/account/partner/invite/accept**.
2. Länken ansluter dig till partnerorganisationen och går vidare till portalen.

En länk utan token, en som har gått ut eller en som redan har använts visar en förklaring. En partneradministratör kan skicka en ny inbjudan. Den här inbjudan hör till återförsäljarprogrammet. Hänvisningsprogrammet går man med i inifrån portalen.

## Instrumentpanel, team och profil

| Sida | Sökväg | Användning |
|---|---|---|
| Instrumentpanel | `/account/partner` | Framsteg mot nästa nivå med kraven för den, en varning när certifikat går ut inom 30 dagar, senaste affärerna, utmärkelser och övningssviten |
| Team | `/account/partner/team` | Medlemmar och väntande inbjudningar. Partneradministratörer kan använda **Bjud in medlem** med arbetsadressen för e-post, **Ta bort** en medlem och **Återkalla** en inbjudan. Övriga medlemmar ser bara listan |
| Offentlig profil | `/account/partner/profile` | Posten i den offentliga katalogen Hitta en partner. Du väljer själv om du vill vara med. Fälten är visningsnamn, beskrivning, logotypens URL, länder, språk och tjänster. **Spara posten** sparar dem |
| Avtal | `/account/partner/agreement` | Återförsäljaravtalet på engelska och tyska, att läsa, signera och ladda ned. Sidan visas när Rediacc har öppnat den. Bara ägaren eller en administratör i organisationen kan signera, och ingenting stoppas utan signatur |

En administratör godkänner varje post, och ändras ett offentligt fält skickas posten för nytt godkännande. Bara en partneradministratör kan redigera.

## Bli certifierad

1. Öppna **/account/partner/study**. Tre spår (försäljning, teknik och klustring) är följder av moduler.
2. Öppna en modul. Lektionen har interaktiva aktiviteter, och **Markera som klar** låses upp när du har provat alla aktiviteter.
3. När modulerna i ett spår är klara blir **Gör provet** nästa steg.
4. Öppna **/account/partner/exam/:track** och välj **Starta provet**. Provet har 20 frågor på 30 minuter. **Lämna in provet** rättar det.
5. Ett resultat på 10 eller mer är godkänt och ger ett standardcertifikat. Ett resultat på 17 eller mer ger Pro-certifikatet. Om du inte klarar provet rekommenderar resultatvyn moduler att gå igenom igen.

Den dagliga övningen på **/account/partner/drill** är fem frågor om dagen utan tidtagning. Ett fel svar kostar ingenting, varje svar visar en förklaring och sammanfattningen visar den nuvarande och den längsta sviten.

## Certifikat

Sidan på **/account/partner/certificates** listar certifikaten med nummer, innehavare, spår, datum och status. **Ladda ned PDF** sparar ett, och **Kopiera verifieringslänk** ger en länk som vem som helst kan öppna. Förnyelsedatumen styr varningarna på instrumentpanelen.

Den offentliga sidan på **/account/verify** kontrollerar ett certifikatnummer, och **/account/verify/:certificateNumber** öppnar resultatet direkt. Ingen inloggning behövs. Den visar innehavare, spår, program, status och datum, eller anger att numret inte hittades.

## Säljstöd

Översikten på **/account/partner/enablement** samlar argument och guider: vad Rediacc är, en hisspitch, de viktigaste funktionerna, en guide för första mötet, hantering av invändningar, positionering mot konkurrenter, en lösningsväljare, produkt kontra tjänster och en förklaring av prissättningen. Varje ämne öppnas på **/account/partner/enablement/:slug**.

## Gå med i hänvisningsprogrammet

När programmet är öppet kan en organisation bli hänvisningspartner på **/account/partner-program/join**. Bara en ägare eller administratör i organisationen kan ansöka. Sidan leder genom fem steg:

1. **Land**: var företaget är registrerat, från vilket land arbetet som partner huvudsakligen utförs och vilken typ av verksamhet det är, egenföretagare eller företag. Båda länderna måste vara öppna. Sidan säger till när ett av dem inte är det, och då sparas ingenting. Vissa länder kräver en bekräftelse eller ett registreringsnummer. Sidan visar vad som gäller där, och svaren blir en del av avtalet.
2. **Företag**: namn, webbplats och ett momsregistreringsnummer eller ett organisationsnummer.
3. **Det här tjänar du**: ersättningstabellen, bonusen, gränsen och reglerna på en sida, med de belopp som gäller.
4. **Regler**: fem korta frågor som går att försöka på så många gånger som behövs.
5. **Avtal**: namn, befattning och en bekräftelse på rätten att skriva under. Portalen kan först be om en identitetskontroll.

Avtalet finns med en engelsk och en tysk text, och en växel visar den ena eller den andra. Båda signeras samtidigt, och en och samma PDF innehåller båda. Den engelska texten gäller. Där den tyska texten är förmånligare för partnern får partnern förlita sig på den. Bredvid signaturen finns en fråga som inte ingår i avtalet: om [topplistan](#leaderboard-and-leaving-it) får visa ett namn. Ingenting är förvalt, och det går att signera både med Ja och med Nej.

En ansökan kan behöva vänta, till exempel på att en person granskar den, på en ledig partnerplats eller på en momskontroll. Sidan anger orsaken och nästa steg. En avslagen ansökan visar vad granskaren skrev och när en ny ansökan är möjlig. Efter signeringen visar en välkomstsida den personliga länken och koden och erbjuder det signerade avtalet. En partner vars avtal har upphört kan gå med igen från startsidan. Kontrollerna körs igen, och om det var Rediacc som avslutade det tidigare avtalet, eller om historiken behöver ses över, fattar en person först ett beslut.

## Startsidan för hänvisningar och länken

Sidan på **/account/partner-program** är startsidan för en hänvisningspartner. Den visar den personliga länken och koden med kopieringsknappar samt ett färdigt meddelande som öppet säger att avsändaren får betalt. En partner säger detta överallt där länken eller koden delas, och skickar inga oombedda mejl och ringer inga oombedda samtal. Bara en ägare eller administratör i organisationen ser den här sidan. Ersättningar, uppsägning och utbetalningsregler kommer från den signerade versionen av avtalet, så nya belopp når en partner bara genom en ny signatur. En banner ber om den signaturen, och signerade kopior kan laddas ned här.

Ett företag räknas när det registrerar sig via länken eller anger koden på sin abonnemangssida. Koden godtas inom den period som portalen visar där, räknat från företagets första registrering, och bara före dess första betalning. Ett företag räknas som en kund, även med flera konton, till exempel med samma ägare, e-postdomän för företaget eller momsregistreringsnummer. När två partner introducerar ett och samma företag räknas den tidigare introduktionen. Kunden ser ett meddelande som namnger partnern. Listan över introduktioner visar en status och ersättningen hittills, utan privata uppgifter om kunden.

| Status | Betydelse |
|---|---|
| Registrerad | Kunden har ett konto. Ingenting är intjänat ännu |
| Har köpt | Det finns en beställning. Ersättningen följer betalningen |
| Betalar | Kunden betalar i delar, och ersättningen växer med varje betalning |
| Betald | Kunden har betalat |
| Räknas inte | Ingen ersättning. Raden anger orsaken, till exempel att en annan partner kom först |

Ett pausat eller avslutat partnerkonto behåller sin lista, och sidan säger vad det betyder för länken.

Vissa introduktioner kan inte ge någon ersättning, eftersom partnern även har en skyldighet mot kunden. Före den första betalningen ställer sidan därför några frågor, till exempel om partnern beslutar om inköpet åt en kund eller ger kunden råd mot betalning. Ett ja är ingen anklagelse. En person tittar på det och pratar med partnern. Svaren kan lämnas på nytt när något ändras. En gång om året frågar sidan också om större delen av företagets inkomster kommer från Rediacc. Ingen ersättning går förlorad på grund av det svaret.

## Intäkter och avräkningar

Sidan på **/account/partner-program/earnings** visar vad som är intjänat, vad som kommer med på nästa avräkning, vad som förs över och vad som är betalt, med datum för nästa avräkning. Det finns en avräkning för varje månad, och pengarna kommer senast den sista dagen i nästa månad. Varje avräkning kan visas eller laddas ned som PDF, och en rättelse listas med sin orsak.

Ersättningarna räknas ut i amerikanska dollar och betalas i euro. Avräkningen använder Europeiska centralbankens senaste kurs före avräkningsdagen. Därefter ändras inte beloppet i euro.

För en hänvisningspartner förs ett belopp under den minsta utbetalning som anges på sidan över och går inte förlorat. Det betalas ut minst en gång om året, med avräkningen för december, eller med nästa avräkning när partnern begär det på sidan. En säljagent har inget minsta belopp.

När en kund får pengar tillbaka kan ersättningen till en hänvisningspartner bli lägre. För en och samma kund är den aldrig mer än en fast andel av de pengar som Rediacc behåller. Avtalet anger andelen, och en liten återbetalning ändrar ofta ingenting. Avräkningen visar vad som har tagits emot, betalats tillbaka och behållits, och hur mycket ersättningen då högst kan vara. En säljagents provision blir lägre bara när orsaken till återbetalningen inte låg hos Rediacc.

Varje avräkning är också fakturan, om inte partnern på sidan Intäkter väljer att skicka egna fakturor. Från och med nästa avräkning skickar partnern då en faktura som PDF till contact@rediacc.com och anger dess nummer på avräkningens sida. Betalningen väntar på det numret.

**Något stämmer inte** på en avräkning skickar ett kort meddelande till en person, fram till det datum som visas där, även efter betalningen. Det stoppar inte utbetalningen av beloppet på avräkningen. Bara den del som frågan gäller väntar på svaret.

**Invänd mot fakturan** är något annat, och ett felaktigt belopp kräver det inte. Lagen ger en partner rätt att invända mot avräkningen som faktura. Dokumentet upphör då genast att vara en faktura, och sidan kan inte ta tillbaka det. Beloppet betalas fortfarande. Partnern skriver en egen faktura och anger dess nummer på avräkningens sida.

## Skatte- och utbetalningsuppgifter

Ett kort på sidan Intäkter innehåller juridiskt namn, adress och land, momsregistreringsnummer eller skattenummer, om moms debiteras, kontoinnehavaren, IBAN och eventuellt BIC. För en utbetalning måste dessa uppgifter vara fullständiga. När du sparar begärs en identitetskontroll. Efteråt visas bara de fyra sista tecknen i skattenumret och IBAN, och ett fält som lämnas tomt behåller det sparade värdet. Varje ändring av bankkontot eller dess innehavare skickar dessutom ett mejl till organisationens ägare och administratörer.

Bankkontot måste stå i partnerns eget namn eller i företagets namn. Ett konto i ett annat namn granskas först av en person hos Rediacc, och partnern får ett mejl. Pengarna förblir partnerns. Den första betalningen till ett nytt konto väntar minst två och högst sju dagar, och Rediacc ringer partnern innan den skickas. Det skyddar partnerns pengar.

## Kalkylator

Sidan på **/account/partner-program/calculator** visar vad en beställning ger. Den tar planen, antalet licenser, månadsvis eller årlig fakturering och en eventuell rabatt. Resultatet ger priset för det första året, ersättningen och det högsta belopp som beställningen kan ge. En hänvisningspartner ser även bonusstegen. En partner med båda rollerna väljer vilken som ska visas. Återförsäljare prissätter sina egna offerter i offertverktyget. En partner med signerat avtal ser beloppen i den signerade versionen av avtalet. En stor beställning från en introducerad kund säljs direkt av Rediacc och ger den högsta ersättningen, om inte en återförsäljare har registrerat kunden först.

## Säljagenter

Säljagenter går med genom inbjudan. Sidan på **/account/partner-program/agent** visar det aktuella steget:

1. **Ansök** med antalet anställda och var det kan kontrolleras, vägen in (en hänvisningspartner vars kunder har betalat, eller ett etablerat företag), de två länderna med deras frågor, företagsuppgifterna, några frågor om erfarenhet samt referenser. Agenter är företag med minst 3 anställda. Ett mindre företag får se vägen till hänvisningsprogrammet, och ingenting sparas. En person läser varje ansökan.
2. Gör [intervjun](#agent-interview).
3. Tacka ja till inbjudan före det datum som visas genom att läsa och signera avtalet. Rediacc signerar sedan också, och PDF-filen kan laddas ned. De två språken och frågan om namnet fungerar som i [hänvisningsprogrammet](#join-the-referral-program).

En aktiv agent hittar ett kort med en personlig länk och kod, intäkterna, länkar till avräkningarna och kalkylatorn, kunderna, materialet att läsa före samtal med kunder samt avtalet. Signerade kopior kan laddas ned. En gång om året bekräftar en kort försäkran att arbetet fortfarande är självständigt. En ny version av avtalet visas för läsning och signering.

Ibland kommer en kund genom en agents arbete, men utan länken eller koden, eller så har även andra bidragit. Agenten kan rapportera den kunden på samma sida, även efter att avtalet har upphört. Sidan frågar efter namnet, kontots e-postadress, dagen för den första kontakten och vad agenten gjorde. Agenten informerar kontaktpersonen hos kunden innan rapporten skickas. En person beslutar och anger orsaken. När en annan partner har kunden kan agenten få en andel.

## Agentintervjun

Sidan på **/account/partner-program/interview** är för en inbjuden kandidat, och agentsidan länkar till den. En välkomstsida förklarar vad som händer, och en samtyckestext kommer före alla frågor. Svaren kan talas in eller skrivas. Båda sätten använder samma frågor och räknas lika.

I samtalet är det en AI som pratar med kandidaten, inte en person. Först görs ett mikrofontest, och samtalet kan när som helst stoppas och fortsättas skriftligt. Ett skriftligt utkast sparas medan det skrivs, och skickade svar kan inte ändras.

En person läser svaren och beslutar. Det finns ingen poäng. Svaren sparas som text till det datum som visas på sidan, och ljudet sparas inte. Från samma sida kan de laddas ned eller raderas. Om ansökan ännu inte har avgjorts går den tillbaka till en person, som kan bjuda in kandidaten till en ny intervju. Efter ett samtal kan kandidaten fram till beslutet läsa den nedskrivna texten och påpeka vad som är fel i den.

## Säga upp avtalet

Båda parter kan säga upp ett signerat avtal. En ägare eller administratör säger upp i portalen med **Säg upp**, på startsidan för hänvisningar eller på agentsidan. Portalen visar slutdatumet först och kan begära en identitetskontroll. Uppsägning med brev eller mejl gäller också, och en person hos Rediacc registrerar den. Fram till slutdatumet fortsätter allt som förut. Uppsägningstiden och reglerna för tiden efter slutet finns i avtalet, som fortsätter att vara tillgängligt som PDF. En säljagent som säger upp kan förlora en betalning vid avtalets slut, så det avsnittet är värt att läsa först.

Efter slutet räknar länk och kod inga nya kunder, listan över introduktioner syns fortfarande och intjänade ersättningar finns kvar. Det går att komma tillbaka senare, och ibland fattar en person först ett beslut.

Ett konto kan inte stängas så länge det har ett avtal, har pengar att fordra eller fortfarande kan ge ersättning för en introducerad kund. Efter att ett hänvisningsavtal har upphört kan ägaren vänta på de ersättningarna, eller avstå från dem och stänga kontot direkt. Att avstå från dem går inte att ångra. En säljagents provision går inte att avstå från, så det kontot förblir öppet tills ingen mer provision kan komma.

## Topplistan och hur du lämnar den

Sidan på **/account/partner-program/leaderboard** visar personliga framsteg och märken. När tillräckligt många partner deltar läggs en jämförelse till, därefter gemensamma milstolpar och senare de tio främsta partnerna, var och en med ett intervall för antalet kunder. Ett namn visas bara om partnern har sagt ja. Alla andra visas som ”Partner”. Den listan startar först efter förhandsbesked med en förhandsvisning. Sidan visar aldrig pengar eller vilka kunderna är.

Frågan om namnet kommer vid signeringen. Partnern väljer vilket namn som ska visas, och det kan skilja sig från företagsnamnet. Svaret kan när som helst ändras på den här sidan med ett klick, och det ändrar ingenting i avtalet eller ersättningen. En person hos Rediacc kan ta bort ett namn, till exempel när det tillhör ett annat företag. Sidan visar då orsaken, och partnern kan välja ett annat namn.

**Lämna topplistan** tar bort en partner från det som andra ser, direkt och när som helst. Avtalet och ersättningarna ändras inte, och med **Kom tillbaka** går du med igen.

## Partnerchatt

På sidan **/account/partner-program/chat** svarar en AI på frågor om produkten och partnerprogrammet utifrån den offentliga dokumentationen och säljguiderna, med länkar till källorna. Den kan ha fel, så det är värt att kontrollera de länkade sidorna. Frågor fungerar bäst på engelska. Kundnamn och hemligheter hör inte hemma i chatten, och sidan anger hur texten hanteras. Chatten är för aktiva partner.

## Tipsa och tjäna

Sidan på **/account/refer** är för företagskunder. En aktiv partner delar i stället partnerlänken. Sidan beskrivs i [Abonnemang och licensiering](/sv/docs/subscription-licensing#refer-and-earn).

## Relaterat

- [Partnerns kunder, affärer och offerter](/sv/docs/partner-portal-customers)
- [Partneradministration](/sv/docs/admin-portal-partners)
- [Abonnemang och licensiering](/sv/docs/subscription-licensing)
