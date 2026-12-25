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
sourceHash: "1ee5ff3f323743c4"
---

# Konfigurationslager

Konfigurationslageret holder en organisations CLI-konfigurationer synkroniseret mellem enheder og teammedlemmer. Konfigurationerne krypteres på enheden før upload, så serveren kun gemmer krypteret tekst og aldrig har en nøgle, der kan åbne en af dem. Siden [Sikkerheden i konfigurationslageret](/da/docs/config-storage-security) beskriver, hvad det beskytter mod, og hvad det ikke beskytter mod.

## Sådan virker det

- **Organisationsnøgle.** Som standard krypterer én nøgle alle teams' konfigurationer. Hvert medlem har en forseglet kopi.
- **Måder at låse op på.** En oplåsningsnøgle, som er en adgangsnøgle, der åbner boksen, eller gendannelseskoden. Hver af dem åbner konfigurationen.
- **Godkendelsesnøgler.** En hvilken som helst adgangsnøgle. Den signerer farlige kommandoer og åbner aldrig konfigurationen.

Oplåsning sker pr. enhed. Efter én oplåsning kræver det daglige CLI-arbejde ingen tryk på adgangsnøglen.

## Opsætning

Forudsætninger: tofaktorgodkendelse på kontoen, en udbyder af adgangsnøgler med PRF-understøttelse (eller en telefon via QR) og Chrome 133+, Edge 133+, Firefox 130+ eller Safari 17+.

1. Åbn **Boks** i portalens indstillinger, og klik på **Sæt boksen op**.
2. Registrer en oplåsningsnøgle, og klik på **Opret konfigurationslager**.
3. Gem **gendannelsessættet**. Opsætningen fuldføres ikke uden det.
4. Tilføj en ekstra oplåsningsnøgle, så du ikke bliver låst ude, hvis du mister en enhed.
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

- **Kort besked.** En oplåst portal indlæser selv den nyere version og viser en kort besked som `v43 by <name>, 2 min ago: machines/x changed` med de to første ændrede stier og antallet af de øvrige.
- **Låst.** En låst portal indlæser intet og viser `Config changed (v43 by <name>). Unlock to load.` én gang pr. version.
- **Fletning i editoren.** Konfigurationseditoren overskriver aldrig ændringer, der ikke er gemt. Den viser et banner om, at der findes en nyere version, og fletter, når du gemmer: redigeringer af forskellige felter kombineres, og et felt, der er ændret begge steder, vises på en liste, så du for hver række kan beholde din redigering eller tage den anden version. Du kan først gemme, når der er valgt i alle rækker, og resultatet består skematjekket.
- **CLI.** `rdc vault status` viser den cachede version og serverens version samt hvem der har skrevet den og hvornår. Offline udskriver den `serverVersion: unknown`. Et push, der stadig giver konflikt efter tre forsøg, angiver serverens version og forfatter og henviser til `rdc vault refresh`.

## Teamisolering
<!-- proof: config-isolation -->

Skiftet til én boks pr. team er ikke tilgængeligt i denne version.

En organisations ejer kan give hvert team sit eget konfigurationslager og sin egen nøgle. Ejeren bekræfter med en adgangsnøgle og holder derefter siden åben, mens browseren flytter alle gemte versioner af hvert teams konfigurationer over under teamets nye nøgle. Et gendannelsessæt vises én gang til sidst, og det åbner alle de nye lagre. Alle, der havde organisationsnøglen før ændringen, beholder den, så det, de allerede har fået fat i, forbliver læsbart. Isoleringen beskytter det, der skrives bagefter.

## Endnu ikke tilgængeligt

Det er endnu ikke muligt at vælge en anden standardkonfiguration fra portalen. Indtil teamisolering er slået til, deler alle teams' konfigurationer én organisationsnøgle, og afgrænsningen til teams er adgangskontrol på serversiden, ikke kryptografisk isolering.

## Relateret

- [Nøgler og gendannelse](/da/docs/config-storage-keys), adgangsnøgler, gendannelsessæt, medlemmer og nøgleskift
- [Tilmelding og synkronisering](/da/docs/config-storage-sync), tilmelding uden grafisk brugerflade, offlinelæsning, versioner
- [Sikkerheden i konfigurationslageret](/da/docs/config-storage-security), beskyttelse, begrænsninger og fejlfinding
- [Sikkerhedsmodel](/da/docs/security-model), hvem der kan se hvad
- [Webkonsol](/da/docs/web-console), oplåsning i browseren
