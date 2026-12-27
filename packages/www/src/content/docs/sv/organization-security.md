---
title: Organisationens säkerhet
description: Se vilka medlemmar som har tvåfaktorsautentisering, kräv den för hela organisationen och återställ en avstängd medlem.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: sv
sourceHash: "72a446ccf3fef951"
---

# Organisationens säkerhet

På sidan Organisationens säkerhet i portalen ställer du in skydd som gäller alla medlemmar i en organisation. Den här sidan beskriver medlemmarnas status för tvåfaktorsautentisering, kravet på tvåfaktorsautentisering för hela organisationen, gränserna för portalsessioner, tokens, agentbehörigheter och obevakade fönster, domänerna för inbjudningar, de obligatoriska säkerhetsmejlen, de tre säkerhetsnivåerna, checklistan, pausade ändringar och exporten för regelefterlevnad.

## Medlemmarnas tvåfaktorsstatus

Ägare och administratörer ser en 2FA-kolumn på sidan Medlemmar. För varje medlem visas TOTP, Passkey eller Ingen, och filtret Utan 2FA listar bara de medlemmar som inte har någondera. En medlem som inte är ägare eller administratör ser inte kolumnen, och förfrågan om medlemmar utelämnar fältet.

En passkey som är kopplad till någon av medlemmens konfigurationsidentiteter räknas som tvåfaktorsautentisering, på samma sätt som en autentiseringsapp.

## Reservkoder

När konfigurationen av tvåfaktorsautentisering har visat reservkoderna registrerar knappen **Jag har sparat mina koder** att medlemmen har lagrat dem. Bekräftelsen rensas när koderna skapas på nytt. Säkerhetschecklistan har raden Reservkoderna är sparade, som följer bekräftelsen. Se [Kontosäkerhet och API](/sv/docs/account-security).

## Kräv tvåfaktorsautentisering

En ägare eller administratör slår på Kräv tvåfaktorsautentisering på sidan Organisationens säkerhet, eller bekräftar det med en passkey på ett kort i [assistentchatten](/sv/docs/ai-console#portal-settings-in-the-chat). Ändringen kräver tre saker:

- Den som gör ändringen har tvåfaktorsautentisering aktiverad. Annars nekas förfrågan.
- En förstärkt session.
- En respittid på 1 till 30 dagar, 14 som standard. Ändrar du respittiden senare flyttas inte en löpande tidsfrist.

När kravet slås på sätts tidsfristen till tidpunkten för aktiveringen plus respittiden, och sidan visar det datumet innan ändringen bekräftas. En organisation som aldrig har ändrat inställningen har kravet avstängt.

Varje ändring skriver en händelse `org.security.setting_changed` med det gamla och det nya värdet. Att slå på kravet, eller förkorta respittiden, gäller direkt. Att slå av det eller förlänga respittiden gör organisationen mindre strikt, så ändringen pausas i väntan på godkännande (se [Pausade ändringar](#held-changes)).

## Respittid och avstängning

Medan kravet är på är varje medlem i ett av tre tillstånd:

| Tillstånd | Betydelse |
|---|---|
| Uppfyller kravet | Har TOTP eller en passkey, eller är ägare. |
| Respittid | Har ingetdera, och tidsfristen har inte passerat. |
| Avstängd | Har ingetdera, och tidsfristen har passerat. |

En medlem som går med efter att kravet har slagits på får hela respittiden från dagen då medlemmen gick med. Ägare stängs aldrig av.

Avstängningen gäller bara den organisationen. Medlemskap, team och data behålls, och samma person har full åtkomst i organisationer som inte kräver tvåfaktorsautentisering. En avstängd medlem nekas med `ORG_TWO_FACTOR_REQUIRED` vid varje förfrågan för organisationen: portalsidor, konfigurationer, API-tokens och agentbehörigheter. Inloggning, kontoinställningar, konfiguration av tvåfaktorsautentisering, listan över organisationer, byte av organisation och att lämna organisationen är fortfarande tillgängliga.

I portalen ser en avstängd medlem en konfigurationsskärm med länk till kontoinställningarna. I CLI:t stoppar kommandot med en rad som namnger organisationen och URL:en för konfigurationen.

## Påminnelsemejl

Medlemmar utan tvåfaktorsautentisering får ett mejl när kravet slås på och igen 7, 3 och 1 dagar före tidsfristen. Med en respittid på 7 dagar eller mindre skickas varken mejlet vid aktiveringen eller de påminnelser som skulle ha hamnat före den. Det första mejlet är då påminnelsen för det fönster som aktiveringen infaller i: påminnelsen 7 dagar före vid en respittid på 4 till 7 dagar, 3 dagar före vid 2 till 3 dagar och 1 dag före vid 1 dag. Ett meddelande om avstängning följer efter tidsfristen. Ägare och administratörer får en sammanfattning vid tidsfristen som namnger de avstängda medlemmarna. Varje mejl skickas en gång.

## Återställ åtkomst

En avstängd medlem aktiverar TOTP eller lägger till en passkey i kontoinställningarna. Åtkomsten kommer tillbaka vid nästa förfrågan, utan att medlemmen behöver logga in igen. Medlemmens tokens och agentbehörigheter fungerar igen i samma ögonblick.

En ägare i en organisation som kräver tvåfaktorsautentisering kan inte stänga av sin egen. Slå av kravet först.

När kravet slås av rensas tidsfristen.

## Gränser för sessioner

Kortet Gränser för portalsessioner begränsar hur länge en portalsession lever:

- **Tidsgräns vid inaktivitet.** 15 till 10 080 minuter utan tangenttryckning eller rörelse med pekaren. Bakgrundshämtningar i en öppen flik räknas inte som aktivitet.
- **Sessionens livslängd.** 1 till 8 760 timmar efter inloggningen, oavsett om du är aktiv.

Båda gränserna är av som standard, och ett tomt fält stänger av gränsen. För en medlem i flera organisationer gäller den strängaste gränsen av alla.

Portalen förnyar sin session med högst 15 minuters mellanrum, och varje förnyelse kontrollerar båda gränserna. En session som har passerat en gräns avslutas, inloggningssidan anger orsaken (inaktivitet eller livslängd) och en händelse `auth.session.expired` skrivs. Inloggningar i CLI:t är API-tokens, så för dem gäller gränsen för tokens nedan i stället.

## Gränser för token, behörigheter och obevakat läge

Kortet Gränser för token, behörigheter och obevakat läge anger den längsta tid som varje inloggningsuppgift får gälla i organisationen:

| Gräns | Intervall | Standard |
|---|---|---|
| Längsta giltighet för API-token | 1 till 365 dagar | 365 dagar |
| Varje API-token måste ha ett slutdatum | på eller av | av |
| Längsta agentbehörighet | 1 till 30 dagar | 30 dagar |
| Längsta obevakade fönster | 0 till 24 timmar, 0 är av | 24 timmar |

En förfrågan utöver en gräns nekas med `ORG_TTL_FLOOR`, som anger maxvärdet: en API-token som gäller för länge, en token utan slutdatum när slutdatum krävs, en agentbehörighet som gäller för länge eller ett obevakat fönster som är längre än maxvärdet. En ny agentbehörighet gäller i 7 dagar, eller så länge som maxvärdet tillåter när det är kortare. Ett maxvärde på 0 timmar nekar alla obevakade fönster. En inloggningstoken för CLI:t upphör senast vid maxvärdet för API-token.

Sänker du en gräns förkortas också det som redan har utfärdats. Varje längre API-token och agentbehörighet upphör vid det nya maxvärdet räknat från nu, och ett öppet obevakat fönster upphör vid sin start plus det nya maxvärdet. Kräver du slutdatum får varje token utan slutdatum ett slut vid maxvärdet räknat från nu. Ingenting förlängs någonsin.

## Domäner för inbjudningar

Kortet Domäner för inbjudningar begränsar vem som kan gå med. När en lista är inställd nekas en inbjudan till en adress utanför den, och det gäller även att godta en inbjudan med en sådan adress, båda med `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` släpper bara in adresser på example.com.
- `*.example.com` släpper in underdomäner som `eu.example.com`, men varken example.com i sig eller en liknande domän som `example.com.evil.io`.
- Jämförelsen tar inte hänsyn till stora och små bokstäver.

En tom lista släpper in alla domäner, vilket är standard. Befintliga medlemmar utanför listan förblir medlemmar, och inbjudningar till partner kontrolleras inte.

## Obligatoriska säkerhetsmejl

Fem säkerhetsmejl är valfria för varje användare: inloggning från en ny enhet, godkänd enhetskod, skapad API-token, spärr efter misslyckade inloggningar och återkallad session. En organisation kan göra vilket som helst av dem obligatoriskt. En medlem som har valt bort ett sådant får ändå det obligatoriska mejlet, och sidan Aviseringar visar reglaget låst med namnet på den organisation som kräver det. En användare som inte tillhör någon sådan organisation behåller sitt eget val.

## Säkerhetsnivåer

Kortet Säkerhetsnivå erbjuder tre förinställningar. Standard är det en organisation har innan något ändras, förutom respittiden för tvåfaktorsautentisering, som börjar på 14 dagar. Härdad och Strikt sätter var sin strängare miniminivå för inställningarna nedan. Värdena visas så som exporten för regelefterlevnad skriver dem: `off` betyder ingen gräns, `none` är en tom lista och `≤ 60` är ett tak i minuter.

| Inställning | Exportnyckel | Standard | Härdad | Strikt |
|---|---|---|---|---|
| Kräv tvåfaktor | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Respittid för tvåfaktor (dagar) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Sessionens tidsgräns vid inaktivitet (minuter) | `session.idleMinutes` | `off` | `720` | `60` |
| Sessionens livslängd (timmar) | `session.absoluteHours` | `off` | `168` | `24` |
| Längsta giltighet för API-token (dagar) | `token.apiMaxDays` | `365` | `90` | `30` |
| API-token måste ha slutdatum | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Längsta agentbehörighet (dagar) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Längsta obevakade fönster (timmar) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Obligatoriska säkerhetsmejl | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Längsta tid till inaktivitetslås för lagret (minuter) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Längsta godkännandefönster (minuter) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Tillåt farliga åtgärder | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Ny inbjudan efter nyckelbyte | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimikrav för förstärkt verifiering | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Avstängda AI-lägen | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Giltighetshorisont för SSH-pass (dagar) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| En annan organisations övertagande av ett repository | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Inställningen för övertagande av ett repository styr hur en annan betalande organisation får ta över ett repository som är bundet till den här organisationen: med ett bevis på repositorynyckeln och sedan 7 eller 30 dagar att invända, eller endast med godkännande av en ägare eller supporten. Att ta över med ett bevis är inte tillgängligt än, så i dag kräver en överföring det godkännandet på alla nivåer.

Nivåerna Härdad och Strikt gör också vissa säkerhetsmejl obligatoriska. Inställningarna för konfigurationslagret gäller bara en organisation som har ett. En förinställning rör aldrig skydden i checklistan, till exempel kravet på passkey eller säkerhetskontakten.

## Anpassad och uppfyller

Kortet visar den aktuella etiketten och vad organisationen uppfyller. Uppfyller är den högsta nivå där de aktuella värdena klarar alla miniminivåer. Etiketten är den tillämpade nivån så länge alla dess miniminivåer hålls. Ändrar du en inställning till ett mindre strikt värde än den tillämpade nivåns miniminivå blir etiketten Anpassad. Skärper du en inställning utöver nivån behålls etiketten. Under Anpassad kan varje inställning ändras för sig.

En organisation som aldrig har tillämpat en nivå får en gång etiketten för den nivå den uppfyller. Inga inställningar som den har gjort ändras.

## Förhandsgranska och tillämpa

När du väljer en nivå visas en förhandsgranskning innan något ändras: varje inställning som ändras, med gammalt och nytt värde, och följderna:

- medlemmar utan tvåfaktorsautentisering och den respittid de får;
- sessioner som avslutas vid nästa förnyelse, och deras medlemmar;
- API-tokens och agentbehörigheter som förkortas, och obevakade fönster som avslutas;
- medlemmar vars bortvalda mejl blir obligatoriska;
- medlemmars val för inaktivitetslås som begränsas till den nya gränsen.

Bekräftelsen tillämpar exakt den förhandsgranskade planen och kräver en förstärkt session. Om ett värde har ändrats sedan förhandsgranskningen nekas tillämpningen med `LEVEL_PREVIEW_STALE`, och en ny förhandsgranskning behövs. Varje inställning som planen skärper gäller direkt. De inställningar som den försvagar väntar tillsammans som en enda pausad ändring. Minimikravet för förstärkt verifiering och listan över AI-lägen hör till den förseglade konfigurationspolicyn, som servern inte kan skriva, så tillämpningen lämnar dem väntande tills de sparas från ett upplåst konfigurationslager. Nivån registreras först när allt har tillämpats: så länge ett steg väntar eller en ändring är pausad följer etiketten fortfarande den tidigare registrerade nivån (se [Anpassad och uppfyller](#custom-and-meets)), och när den delen har gått igenom registreras nivån om du tillämpar den igen.

## Säkerhetschecklista

Kortet Säkerhetschecklista listar de skydd som en förinställning aldrig ställer in, vart och ett med en status och, så länge det är öppet, en länk för att åtgärda det:

- en passkey krävs för att låsa upp konfigurationslagret;
- en separat godkännandenyckel;
- isolering mellan team och att den upprätthålls på maskinen;
- en säkerhetskontakt;
- återställning för ägare: en andra ägare eller administratör, eller en plats för ett återställningskit som ägaren har;
- reservkoder som sparats av ägaren och varje administratör som använder en autentiseringsapp;
- tvåfaktorsautentisering för varje ägare och administratör;
- domäner för inbjudningar är inställda.

En rad är klar, att göra, inte tillgänglig än (ett skydd som Rediacc ännu inte erbjuder, till exempel en lista över tillåtna IP-adresser eller en granskningsexport) eller ej tillämplig (en rad om konfigurationslagret i en organisation utan konfigurationslager, eller isolering mellan team i en organisation som aldrig har gått över till den, eftersom övergången inte är tillgänglig i den här versionen). [Enkel inloggning](/sv/docs/single-sign-on), SCIM och verifierade domäner är valfria: var och en är klar när den används, ej tillämplig dessförinnan, och ändrar inte poängen. Poängen är den uppfyllda vikten delat med den tillämpliga vikten, av 100, för raderna och alla nivåinställningar. En nivåinställning räknas som uppfylld vid Härdads miniminivå eller strängare.

## Pausade ändringar

En ändring som försvagar en nivåinställning gäller inte direkt, oavsett vilken sida den görs på: organisationens inställningar, inställningarna för konfigurationslagrets session, godkännande och SSH-pass, Tillåt farliga åtgärder, reglaget för ny inbjudan, policyposten eller en tillämpning av en nivå. Två slags inställningar utan nivå pausas på samma sätt: reglaget mot borttagningar av anslutna AI:er och gränserna för vem som kan nå apparna. Svaret är HTTP 202 med oförändrade värden, och kortet Väntande säkerhetsändringar listar ändringen.

- En andra ägare eller administratör, inte den som föreslog ändringen, godkänner den med tvåfaktorsautentisering och en förstärkt session, och den gäller direkt.
- En organisation utan en andra ägare eller administratör tillämpar den efter 24 timmar, om inte en ägare eller administratör avbryter den dessförinnan.
- En pausad ändring går ut efter 7 dagar och tillämpar ingenting.

En skärpning gäller direkt. Kravet på passkey, den separata godkännandenyckeln och domänerna för inbjudningar gäller direkt i båda riktningarna. För att föreslå en ändring behöver den som föreslår den egen tvåfaktorsautentisering.

## Varningar om avvikelser

När en försvagning tillämpas, eller etiketten ändras till Anpassad, registrerar en händelse `org.security.posture_drift` den gamla och nya etiketten, inställningarna, den som gjorde ändringen och den som godkände den. Varje ägare får ett meddelande, och varje ägare och säkerhetskontakten får ett mejl. Varningen är obligatorisk: ingen aviseringsinställning stänger av den.

## Export för regelefterlevnad

Kortet Export för regelefterlevnad laddar ned en JSON- eller CSV-fil för ägare och administratörer: en rad per inställning med det aktuella värdet, värdet på varje nivå, etiketten och vad organisationen uppfyller, kontrollerna i SOC 2 och ISO 27001 och den senaste ändringen med vem som gjorde och godkände den, därefter raderna i checklistan och poängen. Varje nedladdning skriver en händelse `org.security.exported`. Sidorna om [SOC 2](/sv/docs/legal-soc2) och [ISO 27001](/sv/docs/legal-iso27001) kopplar varje exportnyckel till dess kontroller.
