---
title: Organisationssikkerhed
description: Se, hvilke medlemmer der har tofaktorgodkendelse, kræv den for hele organisationen, og gendan adgangen for et suspenderet medlem.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: da
sourceHash: "72a446ccf3fef951"
---

# Organisationssikkerhed

Siden Organisationssikkerhed i portalen fastsætter beskyttelser, der gælder for alle medlemmer af en organisation. Denne side dækker medlemmernes status for tofaktorgodkendelse, kravet om tofaktorgodkendelse for hele organisationen, grænserne for portalsessioner, tokens, agenttilladelser og uovervågede tidsrum, domænerne for invitationer, de obligatoriske sikkerhedsmails, de tre sikkerhedsniveauer, tjeklisten, tilbageholdte ændringer og compliance-eksporten.

## Medlemmernes status for tofaktorgodkendelse

Ejere og administratorer ser en 2FA-kolonne på siden Medlemmer. For hvert medlem vises TOTP, Adgangsnøgle eller Ingen, og filteret Uden 2FA viser kun de medlemmer, der ikke har nogen af delene. Et medlem, der ikke er ejer eller administrator, ser ikke kolonnen, og forespørgslen på medlemmer udelader feltet.

En adgangsnøgle, der er knyttet til en af medlemmets konfigurationsidentiteter, tæller som tofaktorgodkendelse på lige fod med en godkendelsesapp.

## Backupkoder

Når opsætningen af tofaktorgodkendelse har vist backupkoderne, registrerer knappen **Jeg har gemt mine koder**, at medlemmet har gemt dem. Bekræftelsen nulstilles, når koderne genereres på ny. Sikkerhedstjeklisten har en række Backupkoderne er gemt, som følger bekræftelsen. Se [Kontosikkerhed og API](/da/docs/account-security).

## Kræv tofaktorgodkendelse

En ejer eller administrator slår Kræv tofaktorgodkendelse til på siden Organisationssikkerhed, eller bekræfter det med en adgangsnøgle på et kort i [assistentchatten](/da/docs/ai-console#portal-settings-in-the-chat). Ændringen kræver tre ting:

- Den, der udfører den, har selv slået tofaktorgodkendelse til. Ellers afvises forespørgslen.
- En session med ekstra bekræftelse.
- En respitperiode på 1 til 30 dage, 14 som standard. Hvis perioden ændres senere, flytter det ikke en frist, der allerede løber.

Når kravet slås til, sættes fristen til tidspunktet for aktiveringen plus respitperioden, og siden viser datoen, før ændringen bekræftes. I en organisation, der aldrig har ændret indstillingen, er kravet slået fra.

Hver ændring skriver en hændelse `org.security.setting_changed` med den gamle og den nye værdi. At slå kravet til eller forkorte respitperioden virker med det samme. At slå det fra eller forlænge respitperioden lemper organisationens sikkerhed, så ændringen tilbageholdes til godkendelse (se [Tilbageholdte ændringer](#held-changes)).

## Respit og suspendering

Mens kravet er slået til, er hvert medlem i en af tre tilstande:

| Tilstand | Betydning |
|---|---|
| Opfylder kravet | Har TOTP eller en adgangsnøgle, eller er ejer. |
| Respit | Har ingen af delene, og fristen er ikke udløbet. |
| Suspenderet | Har ingen af delene, og fristen er udløbet. |

Et medlem, der kommer til, efter at kravet er slået til, får hele respitperioden fra den dag, medlemmet kommer til. Ejere suspenderes aldrig.

Suspenderingen gælder for den ene organisation. Medlemskab, teams og data bevares, og den samme person har stadig fuld adgang i organisationer, der ikke kræver tofaktorgodkendelse. Et suspenderet medlem afvises med `ORG_TWO_FACTOR_REQUIRED` ved hver forespørgsel til organisationen: portalsider, konfigurationer, API-tokens og agenttilladelser. Login, kontoindstillinger, opsætning af tofaktorgodkendelse, listen over organisationer, skift af organisation og udtræden af organisationen er stadig tilgængelige.

I portalen ser et suspenderet medlem et opsætningsskærmbillede med link til kontoindstillingerne. I CLI'en stopper kommandoen med en linje, der nævner organisationen og URL'en til opsætningen.

## Påmindelsesmails

Medlemmer uden tofaktorgodkendelse får en mail, når kravet slås til, og igen 7, 3 og 1 dag før fristen. Ved en respitperiode på 7 dage eller mindre springes mailen ved aktiveringen over sammen med de påmindelser, der ville falde før aktiveringen: den første mail er den for det vindue, aktiveringen falder i, altså påmindelsen for 7 dage ved en respitperiode på 4 til 7 dage, påmindelsen for 3 dage ved 2 til 3 dage og påmindelsen for 1 dag ved 1 dag. Efter fristen følger én meddelelse om suspendering. Ejere og administratorer får ved fristen en samlet oversigt med navnene på de suspenderede medlemmer. Hver mail sendes én gang.

## Gendan adgangen

Et suspenderet medlem slår TOTP til eller tilføjer en adgangsnøgle i kontoindstillingerne. Adgangen vender tilbage ved næste forespørgsel uden nyt login. Medlemmets tokens og agenttilladelser virker igen i samme øjeblik.

En ejer af en organisation, der kræver tofaktorgodkendelse, kan ikke slå sin egen fra. Slå først kravet fra.

Når kravet slås fra, fjernes fristen.

## Grænser for sessioner

Kortet Grænser for portalsessioner begrænser, hvor længe en portalsession kan leve:

- **Timeout ved inaktivitet.** 15 til 10.080 minutter uden tastetryk eller bevægelse med markøren. En åben fanes forespørgsler i baggrunden tæller ikke som aktivitet.
- **Sessionens levetid.** 1 til 8.760 timer efter login, uanset om sessionen er aktiv.

Begge grænser er slået fra som standard, og et tomt felt slår en grænse fra. Et medlem af flere organisationer er bundet af den strengeste grænse på tværs af dem alle.

Portalen fornyer sin session med højst 15 minutters mellemrum, og hver fornyelse kontrollerer begge grænser. En session, der har overskredet en grænse, slutter, loginsiden nævner årsagen (inaktivitet eller levetid), og en hændelse `auth.session.expired` skrives. Logins fra CLI'en er API-tokens, så de er i stedet bundet af token-grænsen nedenfor.

## Grænser for tokens, tilladelser og uovervåget adgang

Kortet Grænser for tokens, tilladelser og uovervåget adgang fastsætter, hvor længe hver adgangsoplysning højst må gælde i organisationen:

| Grænse | Interval | Standard |
|---|---|---|
| Maksimum for API-token | 1 til 365 dage | 365 dage |
| Alle API-tokens skal udløbe | til eller fra | fra |
| Maksimum for agenttilladelse | 1 til 30 dage | 30 dage |
| Maksimum for uovervåget tidsrum | 0 til 24 timer, 0 er fra | 24 timer |

En forespørgsel ud over en grænse afvises med `ORG_TTL_FLOOR`, som nævner maksimum: et API-token, der gælder for længe, et token uden udløb, mens udløb er påkrævet, en agenttilladelse, der gælder for længe, eller et uovervåget tidsrum, der er længere end maksimum. En ny agenttilladelse gælder i 7 dage eller i maksimum, hvis det er kortere. Et maksimum på 0 timer afviser ethvert uovervåget tidsrum. Et logintoken fra CLI'en udløber senest ved maksimum for API-tokens.

Når en grænse sænkes, forkortes også det, der allerede er udstedt. Hvert API-token og hver agenttilladelse, der gælder længere, udløber ved det nye maksimum regnet fra nu, og et åbent uovervåget tidsrum slutter ved sin start plus det nye maksimum. Når udløb gøres påkrævet, får hvert token uden udløb en udløbsdato ved maksimum regnet fra nu. Intet bliver nogensinde forlænget.

## Domæner for invitationer

Kortet Domæner for invitationer begrænser, hvem der kan komme med. Når der er angivet en liste, afvises en invitation til en adresse uden for den, og det samme gælder accept af en invitation med en sådan adresse, begge med `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` tillader kun adresser på example.com.
- `*.example.com` tillader underdomæner som `eu.example.com`, men hverken example.com selv eller en efterligning som `example.com.evil.io`.
- Sammenligningen skelner ikke mellem store og små bogstaver.

En tom liste tillader alle domæner, og det er standard. Eksisterende medlemmer uden for listen forbliver medlemmer, og partnerinvitationer kontrolleres ikke.

## Obligatoriske sikkerhedsmails

Fem sikkerhedsmails er valgfrie for hver bruger: login fra en ny enhed, godkendt enhedskode, oprettet API-token, spærring efter mislykkede logins og tilbagekaldt session. En organisation kan gøre enhver af dem obligatorisk. Et medlem, der har fravalgt en obligatorisk mail, får den alligevel, og siden Notifikationer viser dens kontakt som låst med navnet på den organisation, der kræver den. En bruger, der ikke er i en sådan organisation, beholder sit eget valg.

## Sikkerhedsniveauer

Kortet Sikkerhedsniveau tilbyder tre forudindstillinger. Standard er det, en organisation har, før den ændrer noget, bortset fra respitten for tofaktorgodkendelse, som begynder ved 14 dage. Skærpet og Streng fastsætter hver et strengere minimum for indstillingerne nedenfor. Værdierne vises, som compliance-eksporten skriver dem: `off` er ingen grænse, `none` er en tom liste, og `≤ 60` er et loft i minutter.

| Indstilling | Nøgle i eksporten | Standard | Skærpet | Streng |
|---|---|---|---|---|
| Kræv tofaktorgodkendelse | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Respit for tofaktorgodkendelse (dage) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Sessionens timeout ved inaktivitet (minutter) | `session.idleMinutes` | `off` | `720` | `60` |
| Sessionens levetid (timer) | `session.absoluteHours` | `off` | `168` | `24` |
| Maksimum for API-token (dage) | `token.apiMaxDays` | `365` | `90` | `30` |
| API-tokens skal udløbe | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Maksimum for agenttilladelse (dage) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Maksimum for uovervåget tidsrum (timer) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Obligatoriske sikkerhedsmails | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Maksimum for lagerets inaktivitetslås (minutter) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Maksimum for godkendelsesperiode (minutter) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Tillad med risiko | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Ny invitation efter nøgleskift | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimum for ekstra bekræftelse | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Deaktiverede AI-tilstande | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Horisont for SSH-pas (dage) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| En anden organisations overtagelse af et repository | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Indstillingen for overtagelse af et repository bestemmer, hvordan en anden betalende organisation kan overtage et repository, der er bundet til denne organisation: med et bevis for repository-nøglen og derefter 7 eller 30 dage til indsigelse, eller kun med godkendelse fra en ejer eller support. Overtagelse med et bevis er ikke tilgængelig endnu, så i dag kræver en overførsel den godkendelse på alle niveauer.

Niveauerne Skærpet og Streng gør også nogle sikkerhedsmails obligatoriske. Indstillingerne for konfigurationslageret gælder kun for en organisation, der har et. En forudindstilling rører aldrig ved beskyttelserne på tjeklisten, for eksempel kravet om adgangsnøgle eller sikkerhedskontakten.

## Brugerdefineret og opfylder

Kortet viser den aktuelle betegnelse, og hvad organisationen opfylder. Opfylder er det højeste niveau, hvor de aktuelle værdier overholder alle minimumskrav. Betegnelsen er det anvendte niveau, så længe alle dets minimumskrav er overholdt. Hvis en indstilling ændres til en værdi, der er lempeligere end det anvendte niveaus minimum, bliver betegnelsen Brugerdefineret. Strammes en indstilling ud over et niveau, bevares betegnelsen. Under Brugerdefineret kan hver indstilling ændres for sig.

En organisation, der aldrig har anvendt et niveau, mærkes én gang med det niveau, den opfylder. Intet, den har indstillet, ændres.

## Forhåndsvis og anvend

Når der vælges et niveau, vises en forhåndsvisning, før noget ændres: hver indstilling, der flyttes, med gammel og ny værdi, samt konsekvenserne:

- medlemmer uden tofaktorgodkendelse og den respit, de får;
- sessioner, der slutter ved næste fornyelse, og deres medlemmer;
- API-tokens og agenttilladelser, der forkortes, og uovervågede tidsrum, der slutter;
- medlemmer, hvis fravalgte mails bliver obligatoriske;
- medlemmers valg af inaktivitetslås, der begrænses.

Bekræftelsen anvender præcis den forhåndsviste plan og kræver en session med ekstra bekræftelse. Hvis en værdi er ændret siden forhåndsvisningen, afvises anvendelsen med `LEVEL_PREVIEW_STALE`, og der skal laves en ny forhåndsvisning. Hver indstilling, som planen strammer, virker med det samme. De indstillinger, den lemper, venter samlet som én tilbageholdt ændring. Minimum for ekstra bekræftelse og listen over AI-tilstande hører til den forseglede konfigurationspolitik, som serveren ikke kan skrive til, så anvendelsen lader dem afvente, indtil de gemmes fra et oplåst konfigurationslager. Niveauet registreres først, når det hele er anvendt: mens et trin afventer, eller en ændring er tilbageholdt, følger betegnelsen fortsat det tidligere registrerede niveau (se [Brugerdefineret og opfylder](#custom-and-meets)), og niveauet registreres, når det anvendes igen, efter at den del er gået igennem.

## Sikkerhedstjekliste

Kortet Sikkerhedstjekliste viser de beskyttelser, en forudindstilling aldrig fastsætter, hver med en status og, mens den er åben, et link til at rette det:

- en adgangsnøgle er påkrævet for at låse konfigurationslageret op;
- en separat godkendelsesnøgle;
- teamisolering og håndhævelse af den på maskinen;
- en sikkerhedskontakt;
- gendannelse for ejeren: en ekstra ejer eller administrator, eller en plads til et gendannelsessæt, som ejeren har;
- backupkoder gemt af ejeren og hver administrator, der bruger en godkendelsesapp;
- tofaktorgodkendelse for alle ejere og administratorer;
- domæner for invitationer er angivet.

En række er udført, mangler, ikke tilgængelig endnu (en beskyttelse, som Rediacc ikke tilbyder endnu, for eksempel en IP-tilladelsesliste eller eksport af revisionsloggen) eller ikke relevant (en række om konfigurationslageret i en organisation uden konfigurationslager, eller teamisolering i en organisation, der aldrig er gået over til den, da overgangen ikke er tilgængelig i denne version). [Single sign-on](/da/docs/single-sign-on), SCIM og verificerede domæner er valgfrie: hver af dem er udført, når den er i brug, ikke relevant før da, og ændrer ikke scoren. Scoren er den opfyldte vægt i forhold til den relevante vægt, ud af 100, på tværs af rækkerne og alle niveauindstillinger. En niveauindstilling tæller som opfyldt, når den er på Skærpets minimum eller strengere.

## Tilbageholdte ændringer

En ændring, der lemper en niveauindstilling, virker ikke med det samme, uanset hvilken side den foretages fra: organisationens indstillinger, konfigurationslagerets indstillinger for sessioner, godkendelse og SSH-pas, Tillad med risiko, kontakten Inviter igen efter nøgleskift, politikposten eller anvendelse af et niveau. To slags indstillinger uden niveau holdes tilbage på samme måde: kontakten mod sletning udført af forbundne AI'er og grænserne for, hvem der kan nå apps. Svaret er HTTP 202 med uændrede værdier, og kortet Ventende sikkerhedsændringer viser ændringen.

- En anden ejer eller administrator, ikke den, der foreslog den, godkender den med tofaktorgodkendelse og en session med ekstra bekræftelse, og den virker med det samme.
- En organisation uden en anden ejer eller administrator anvender den efter 24 timer, medmindre en ejer eller administrator annullerer den først.
- En tilbageholdt ændring udløber efter 7 dage og ændrer intet.

En stramning virker med det samme. Kravet om adgangsnøgle, den separate godkendelsesnøgle og domænerne for invitationer virker med det samme i begge retninger. Det kræver forslagsstillerens egen tofaktorgodkendelse at foreslå en ændring.

## Advarsler om afvigelser

Når en lempelse træder i kraft, eller betegnelsen skifter til Brugerdefineret, registrerer en hændelse `org.security.posture_drift` den gamle og den nye betegnelse, indstillingerne, hvem der udførte ændringen, og hvem der godkendte den. Hver ejer får en meddelelse, og hver ejer og sikkerhedskontakten får en mail. Advarslen er obligatorisk: ingen notifikationsindstilling slår den fra.

## Compliance-eksport

Kortet Compliance-eksport downloader en JSON- eller CSV-fil til ejere og administratorer: én række pr. indstilling med den aktuelle værdi, værdien på hvert niveau, betegnelse og opfyldt niveau, kontrollerne i SOC 2 og ISO 27001 og den seneste ændring med hvem der udførte og godkendte den, derefter tjeklistens rækker og scoren. Hver download skriver en hændelse `org.security.exported`. Siderne om [SOC 2](/da/docs/legal-soc2) og [ISO 27001](/da/docs/legal-iso27001) knytter hver eksportnøgle til dens kontroller.
