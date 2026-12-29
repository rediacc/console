---
title: AI i webbportalen
description: "AI-chatten i portalen: vad den kan, när den frågar innan den ändrar något och när inte, AI-leverantörerna samt användning och krediter."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: sv
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Webbportalen har tre AI-sidor: assistentchatten, leverantörslistan som chatten hämtar från och en sida som visar modellanvändningen och saldot för Rediacc AI-krediter. Chatten läser sin AI-profil från den krypterade konfigurationen, så det går inte att skicka meddelanden när konfigurationen är låst ([Konfigurationslagring](/sv/docs/config-storage)).

**Ändrar chatten saker utan att fråga?** Vissa saker, ja. Den frågar före vissa steg och gör andra ändringar utan att fråga, till exempel ögonblicksbilder för säkerhetskopior, forkar och ändringar i en fork. Reglerna finns under [Assistentchatten](#assistant-chat).

## Assistentchatten

Chatten på **/account/console/ai** är en konversation med en modell som kan läsa och styra organisationens infrastruktur med samma kommandon som [webbkonsolen](/sv/docs/web-console). Den svarar på frågor som vilka repositoryn som körs, när varje säkerhetskopia senast kördes eller om något inte fungerar som det ska, och agerar utifrån svaret.

1. Öppna chatten och skriv en fråga eller en instruktion. **Stoppa** avbryter ett svar som fortfarande strömmar. [Kommandon](#commands-in-the-text-box) skrivs i samma ruta.
2. Om du inte vill behöva namnge en resurs öppnar du chatten från sidan för en maskin eller ett repository, som då bifogas som sammanhang.
3. Välj eventuellt modell och insatsnivå. Båda hämtas som standard från leverantörsprofilen och gäller nästa meddelande.
4. Kontrollera varje kommando som chatten håller inne för godkännande. Chatten visar hela kommandot, och ett godkännande kör det kommandot en gång. Vissa godkännanden kräver en tryckning med din passkey. Tillåt farliga åtgärder omfattar inte kommandon som AI:n föreslår ([Godkännanden](/sv/docs/config-storage#approvals)).

AI:n kan ha fel. Den frågar före vissa steg, och andra steg kan köras utan fråga: den läser loggar och filer, tar ögonblicksbilder för säkerhetskopior, skapar forkar och gör ändringar i en fork som kan ångras. Ett skalkommando som är tillåtet i en fork kan ta bort filer där. Ha en testad säkerhetskopia innan du börjar.

Ett redigerat meddelande behåller den tidigare versionen, och versionspilarna växlar mellan grenarna. Konversationerna listas efter senaste användning och kan fästas, öppnas igen och tas bort. För att öppna en sparad konversation måste konfigurationen vara upplåst. Tokenräknare bredvid ett svar visar indatatokens och utdatatokens, och en kreditetikett visar saldot när Rediacc AI är leverantören.

## Kommandon i textrutan

Chattens textruta tar emot både kommandon och ord. Ett kommando körs direkt, och ingen modell tillfrågas. Det fungerar även där ingen AI-leverantör är konfigurerad.

1. Skriv `rdc` och ett blanksteg. Rutan blir en kommandorad med förslag. Eller skriv `/` för en meny över vad chatten kan göra, till exempel kommandona, recepten, körningarna, en ny chatt och hjälp. Om man skriver vidare hittas också ett kommando som matchar.
2. Tryck på Enter för att köra raden. Ett kommando som behöver ett godkännande frågar först, som överallt i konsolen. En rad där något saknas körs inte, och **Fyll i som formulär** öppnar dess formulär på plats.
3. Klistra in flera rader som alla börjar med `rdc` för att få en enda lista. Den visar varje steg och vad som står i vägen innan det första körs, och det första som misslyckas stoppar resten.
4. Tryck på uppåtpilen i den tomma rutan för att hämta tillbaka det senaste kommandot.

Ett känt kommando utan `rdc` erbjuds bara som kommando. Enter skickar det till assistenten som ord. **Fråga assistenten i stället** gör samma sak med en rad som börjar med `rdc`.

**Läser assistenten de här kommandona?** Med nästa meddelande, ja: kommandot och upp till 4 000 tecken av dess utdata skickas till AI-leverantören. Varje kommando anger detta, och ett tryck håller det borta från assistenten. **Håll mina kommandon dolda för assistenten** i chattens inställningsmeny gör detta för alla kommandon från en person. Ägare och administratörer kan göra det för alla medlemmar på sidan för AI-leverantörer.

Kommandon som körs när ingen konversation är öppen finns under **Mina kommandon**. Assistenten läser dem aldrig.

**Vad körs just nu?** Medan ett kommando körs, har misslyckats utan att någon sett det eller väntar på svar, visar ett litet märke bredvid skicka-knappen det. Ett tryck på märket, eller `/runs` i den tomma rutan, öppnar en kort lista ovanför rutan där varje körning kan öppnas. På andra sidor sitter märket bredvid assistentens knapp. Alla körningar från de senaste 30 dagarna finns under [Körningar](/sv/docs/portal-runs).

## Portalens inställningar i chatten

Chatten kan också hjälpa till med själva portalen. Den svarar med knappar och kort som sidan ritar upp, och ingenting öppnas eller ändras förrän du klickar.

1. **Hitta en inställning.** Fråga var en inställning finns, till exempel ”Var lägger jag till en medlem?”. Svaret har en knapp, **Visa mig**, som öppnar sidan och ramar in inställningen en stund. När en roll inte kan öppna en sida säger chatten vem som kan.
2. **Få säkerhetstips.** Fråga ”Vad skulle göra oss säkrare?”. Ägare och administratörer ser högst tre öppna punkter i [säkerhetschecklistan](/sv/docs/organization-security), var och en med en knapp till sin sida. Webbläsaren gör den här listan, och AI:n ser den inte.
3. **Ändra en personlig inställning.** Be om ett annat språk i portalen, ett mörkt eller ljust tema, eller att slå på eller av aviseringar som popupfönster. Ett kort visar det gamla och det nya värdet. **Ändra** ställer in det, och **Ångra** återställer det gamla värdet.
4. **Gör en regel strängare.** Ägare och administratörer kan kräva tvåfaktorsautentisering av alla, eller ställa in en kortare tid för inaktivitet. Kortet säger först vilka regeln påverkar, och varje ändring kräver en passkey. En regel kan bara göras mildare på sin egen sida.

Chatten ändrar inte medlemmar, roller, planer, betalningar, lösenord eller valvet. Den anger sidan där en person gör det. Skriv inte lösenord, nycklar eller återställningskoder i chatten, eftersom chatten sparas.

## AI-leverantörer

Listan på **/account/console/ai-providers** bestämmer vilka modeller assistenten kan använda. En leverantör är en profil: en förinställning (till exempel Anthropic eller en egen slutpunkt), en bas-URL, en modell, en största utdatastorlek och eventuellt en förvald insatsnivå. Nycklar skrivs till den krypterade konfigurationen, och kontoservern lagrar dem bara i krypterad form. För chatten öppnar den hostade kommandotjänsten bara nyckeln till den leverantör som används, i sitt arbetsminne ([vad den öppnar, och hur länge](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Med en självhostad kommandotjänst kan Rediacc inte öppna dem.

1. Välj **Lägg till leverantör**, fyll i profilen och spara. **Redigera** ändrar en befintlig profil, och en tom nyckel behåller den sparade.
2. Välj **Testa**. Ett riktigt anrop måste använda ett testverktyg och svara. Resultatet visar godkänt eller underkänt med en orsak, HTTP-status, latens och observerade förmågor (strömning, verktyg).
3. Välj **Gör till standard** för att ange profilen som assistenten börjar med. **Ta bort** raderar den från konfigurationen.

Leverantörer gäller en viss konfiguration. Organisationens leverantörer gäller alla team som inte har egna, och ett teams leverantörer går före för det teamet. Ägare och administratörer hanterar organisationens leverantörer, och teamadministratörer hanterar leverantörerna för sitt team. Modellpolicyn på samma sida begränsar vilka modeller medlemmarna får använda.

Med varje meddelande skickar assistenten portalens språk och rollen för den person som skriver till modellen. En ägare eller administratör kan aktivera att även personens namn, namnen på personens team och organisationens namn skickas. Detta är avstängt från början. Det krävs en passkey för att aktivera det. E-postadresser läggs inte till. Modellen kan upprepa dessa uppgifter i ett svar, och svaren sparas tillsammans med chatten.

## Rediacc AI

Rediacc AI är planerat för Enterprise-planen och ännu inte tillgängligt. Med det behöver en organisation ingen egen leverantörsnyckel. Rediacc väljer modellen, och anropen betalas med krediter. Det kommer att erbjudas med Enterprise-planen, i de länder som leverantören av modellen tillåter.

1. När det är tillgängligt öppnar en ägare eller administratör **/account/ai-credits** och godkänner texten om Rediacc AI för organisationen. Medlemmar kan läsa texten.
2. Samtycket kan återkallas på samma sida eller med ett mejl till [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI stängs då av för organisationen.

Anthropic Ireland, Limited besvarar chatten, och Cloudflare, Inc. skickar den vidare. De är underbiträden till Rediacc, och [Personuppgiftsbiträdesavtalet](/sv/data-processing-agreement) anger dem. Kända hemligheter maskeras först; okända hemligheter och personuppgifter maskeras inte. Hemligheter med färre än sex tecken maskeras inte alltid. Använd inte Rediacc AI med särskilda kategorier av personuppgifter (till exempel hälsouppgifter) eller uppgifter som omfattas av yrkesmässig tystnadsplikt. [Integritetspolicyn](/sv/privacy-policy) anger hur länge text och uppgifter sparas.

## AI-användning och krediter

Sidan på **/account/ai-credits**, som visas som AI-fliken i kontoinställningarna, visar modellanvändningen och saldot för Rediacc AI-krediter.

1. Välj en period. Den bestämmer tidsfönstret för alla tabeller.
2. Läs av användningen per dag, per modell och per medlem: anrop, misslyckade anrop samt indatatokens, utdatatokens och cachade tokens. Ägare och administratörer ser alla medlemmar, medan medlemmar bara ser sina egna.
3. Välj **Exportera CSV** för att ladda ned perioden.

I planer som inkluderar Rediacc AI visar kreditposterna vad som har tilldelats, när varje post går ut och dess status (aktiv, utgången eller återbetald). Ett lågt saldo flaggas, och krediter läggs till via supporten. Sidan säger till när Rediacc AI är avstängd för organisationen eller pausad för alla. Användning med organisationens egna leverantörsnycklar visas också här.

## Relaterat

- [Agentiska arbetsflöden](/sv/docs/agentic-operations)
- [Webbkonsolen](/sv/docs/web-console)
- [Konfigurationslagring](/sv/docs/config-storage)
