---
title: Konfigurationslager
description: Krypteret synkronisering af CLI-konfigurationer mellem enheder og teammedlemmer med oplåsningsnøgler, godkendelser og konfigurationer pr. team
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: da
sourceHash: "3e4b39aca00657ee"
---

# Konfigurationslager

Konfigurationslageret holder en organisations CLI-konfigurationer synkroniseret mellem enheder og teammedlemmer. Konfigurationerne krypteres på enheden før upload, så serveren kun gemmer krypteret tekst og aldrig har en nøgle, der kan åbne en af dem. Siden [Sikkerheden i konfigurationslageret](/da/docs/config-storage-security) beskriver, hvad det beskytter mod, og hvad det ikke beskytter mod.

## Sådan virker det

- **Organisationsnøgle.** Én nøgle krypterer alle teams' konfigurationer, medmindre [teamisolering](#team-isolation) er slået til. Hvert medlem har en forseglet kopi.
- **Måder at låse op på.** En oplåsningsnøgle, som er en adgangsnøgle, der åbner boksen, eller gendannelseskoden. Hver af dem åbner konfigurationen.
- **Godkendelsesnøgler.** En hvilken som helst adgangsnøgle. Den signerer farlige kommandoer og åbner aldrig konfigurationen.

Oplåsning sker pr. enhed. Efter én oplåsning kræver det daglige CLI-arbejde ingen tryk på adgangsnøglen.

## Opsætning

Forudsætninger: tofaktorgodkendelse på kontoen, en udbyder af adgangsnøgler med PRF-understøttelse (eller en telefon via QR) og Chrome 133+, Edge 133+, Firefox 130+ eller Safari 17+.

1. Åbn **Boks** i portalens indstillinger, og klik på **Sæt boksen op**.
2. Registrer en oplåsningsnøgle, og klik på **Opret konfigurationslager**.
3. Gem **gendannelsessættet**. Opsætningen fuldføres ikke uden det.
4. Tilføj en separat godkendelsesnøgle på en anden enhed, så godkendelser stadig virker, hvis en enhed går tabt.
5. Forbind CLI'en:

```bash
rdc vault enable
```

Kommandoen udskriver et link og en parringskode. Åbn linket i en browser, der er logget ind på samme konto, bekræft koden, og lås op. Detaljerne står i [Tilmelding og synkronisering](/da/docs/config-storage-sync).

## Oplåsningsnøgler og godkendelsesnøgler

Som standard klarer én adgangsnøgle begge opgaver, når den kan låse op. Et medlem eller hele organisationen kan kræve en separat godkendelsesnøgle. Kompatibilitet for adgangsnøgler og gendannelsessættet er beskrevet i [Nøgler og gendannelse](/da/docs/config-storage-keys).

## Godkendelser

En farlig kommando ændrer eller sletter data på en maskine eller i et repository.

- **Sikker tilstand (standard).** Hver farlig kommando beder om ét tryk på godkendelsesnøglen, som gælder for den kommando én gang.
- **Tillad med risiko.** Slået fra som standard. En ejer eller administrator slår det til for organisationen, og derefter kan et medlem aktivere det i 15 minutter til 8 timer. Et banner vises, indtil det udløber.
- **Ikke omfattet.** Grand-repositories og sletning af hele repositories kræver også godkendelse, mens Tillad med risiko er slået til, og Tillad med risiko dækker ikke kommandoer, som en AI foreslår. AI'en spørger medlemmet før nogle trin, og andre trin kan køre uden et spørgsmål.

## Konfigurationer pr. team

En organisationsindstilling afgør, hvor mange konfigurationer et team må have. En ejer eller administrator ændrer den på siden Boks efter at have bekræftet sin identitet.

| Indstilling | Virkemåde |
|---|---|
| **Én** (standard) | Hvert team har en enkelt konfiguration. |
| **Flere** | Et team må have mere end én. |

- Organisationer, der allerede havde flere konfigurationer for et team, starter på **Flere**. Et skift tilbage til **Én** afvises, så længe et team har mere end én.
- Et teams første konfiguration er dets **standard**, og konsollen åbner den. Sletter du den, bliver teamets ældste tilbageværende konfiguration den nye standard.
- Under **Én** tilbyder `rdc vault enable` at koble sig på konfigurationen, når teamet allerede har en. Uden en terminal afslutter den med en fejl, der angiver konfigurationens id. Kør igen med `--config-id <id>` for at koble dig på.

## Navngivning af konfigurationer

En konfiguration kan have et navn, for eksempel `prod-eu`. Navnet krypteres i browseren eller CLI'en før upload, så serveren kun gemmer krypteret tekst og aldrig læser det. Navne er entydige inden for et team, sammenlignes uden hensyn til store og små bogstaver eller ekstra mellemrum og er på 1 til 64 tegn. En konfiguration uden navn viser sit korte id.

```bash
rdc vault enable --name prod-eu
```

- **Eksisterende navn.** CLI'en kobler sig på konfigurationen med det navn i teamet uden at spørge.
- **Nyt navn.** CLI'en opretter en konfiguration med det navn.
- **Optaget navn.** Kommandoen afslutter og angiver id'et på den eksisterende konfiguration. Vælg et andet navn, eller angiv `--config-id <id>` for at koble dig på.
- **Standard.** Uden `--name` bruges den lokale konfigurations navn.

I portalen giver **Navngiv** en unavngiven konfiguration et navn, og en omdøbning ændrer det. Et nøgleskift krypterer alle navne på ny.

## Ændringer fra andre medlemmer
<!-- proof: config-change-toast -->

Når et andet medlem pusher, får portalen besked om den nye version inden for fem minutter, eller med det samme når vinduet får fokus, og alle læsere kan se, hvem der har skrevet den.

- **Kort besked.** En oplåst portal indlæser selv den nyere version og viser en kort besked som `v43 by <name>, 2 min ago: machines/x changed` med de to første ændrede stier og antallet af de øvrige. En ændring, man selv har foretaget på en anden computer eller med CLI, vises som `v43 by you, outside this tab`. Når navnet ikke er kendt, står der `a member of the organization`.
- **Låst.** En låst portal indlæser intet og viser `Config changed (v43 by <name>). Unlock to load.` én gang pr. version, med de samme ord ved en ændring, man selv har foretaget.
- **Fletning i editoren.** Konfigurationseditoren overskriver aldrig ændringer, der ikke er gemt. Den viser et banner om, at der findes en nyere version, og fletter, når du gemmer: redigeringer af forskellige felter kombineres, og et felt, der er ændret begge steder, vises på en liste, så du for hver række kan beholde din redigering eller tage den anden version. Du kan først gemme, når der er valgt i alle rækker, og resultatet består skematjekket.
- **CLI.** `rdc vault status` viser den cachede version og serverens version samt hvem der har skrevet den og hvornår. Offline udskriver den `serverVersion: unknown`. Et push, der stadig giver konflikt efter tre forsøg, angiver serverens version og forfatter og henviser til `rdc vault refresh`.

## Teamisolering
<!-- proof: config-isolation -->

Som standard deler alle teams' konfigurationer én organisationsnøgle, og serveren bestemmer, hvem der læser hvilket team. Med teamisolering slået til har hvert team sit eget konfigurationslager og sin egen nøgle, så et medlem af ét team ikke har nogen nøgle til et andet teams konfigurationer.

Det er ikke muligt i denne version at lade en organisation skifte til ét lager pr. team. En organisation, der har skiftet tidligere, beholder sine teamlagre og kan gå tilbage.

### Hvad medlemmerne ser

- **Portal.** Næste oplåsning åbner lagrene for medlemmets teams. Når medlemmet åbner et lager for første gang, beder portalen om lagerets bokskode, som en ejer eller administrator læser op i et opkald eller personligt.
- **CLI.** Den første kommando efter ændringen melder, at konfigurationen er flyttet. Har enheden allerede adgang til teamets lager, er det nok at køre kommandoen igen. Ellers viser meddelelsen den `rdc vault enable`-kommando, der skal køres.

### Slå det fra

Kun en ejer kan gøre dette, på `/account/config-storage/isolation` i portalen med **Slå teamisolering fra**. Browseren flytter alle gemte versioner tilbage til organisationens lager og sletter teamlagrene. Ejeren indtaster først koden for hvert medlem, der kun havde et teamlager. Siden viser derefter det link, som de medlemmer åbner organisationens lager med.

Teamkonfigurationerne er skrivebeskyttede, indtil flytningen er færdig. Lukkes fanen, så åbn siden igen: den fortsætter med de teams, der mangler.

### Hvad det ikke beskytter mod

- **Tidligere kopier.** Den, der havde organisationsnøglen før ændringen, kan stadig åbne kopier, der er lavet før den, for eksempel en offlinecache eller en sikkerhedskopi. Isolering beskytter det, der skrives bagefter.
- **Konfigurationen på organisationsniveau.** Den er ikke isoleret, så en hemmelighed, som ét team ikke må se, hører ikke hjemme i den.
- **Ejere og administratorer.** De kan åbne alle teams' lagre.
- **En fjendtlig server.** Den leverer portalens kode, så den ville kunne læse det, browseren dekrypterer.

[Skift organisationsnøglen](/da/docs/config-storage-keys#change-the-organization-key) efter ændringen, så tidligere medlemmers gamle nøgle ikke længere åbner konfigurationen på organisationsniveau.

## Endnu ikke tilgængeligt

- At vælge en anden standardkonfiguration fra portalen.
- At lade en organisation skifte til ét konfigurationslager pr. team.

## Relateret

- [Nøgler og gendannelse](/da/docs/config-storage-keys), adgangsnøgler, gendannelsessæt, medlemmer og nøgleskift
- [Tilmelding og synkronisering](/da/docs/config-storage-sync), tilmelding uden grafisk brugerflade, offlinelæsning, versioner
- [Sikkerheden i konfigurationslageret](/da/docs/config-storage-security), beskyttelse, begrænsninger og fejlfinding
- [Sikkerhedsmodel](/da/docs/security-model), hvem der kan se hvad
- [Webkonsol](/da/docs/web-console), oplåsning i browseren
