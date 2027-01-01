---
title: "Webkonsol"
description: "Kør hele rdc-CLI'en fra browseren med formularer, ressourcevælgere, godkendelser og kørselshistorik"
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: da
sourceHash: "e6ce3d4fb23bbd02"
---

# Webkonsol

Webkonsollen er en brugerflade i browseren oven på `rdc`-CLI'en på `/account/console`. Den genereres ud fra CLI-kontrakten, så hver kommando har en formular med validering og ressourcevælgere, og nye kommandoer dukker automatisk op. Kommandoer, der kan [køre gennem en proxy](/da/docs/proxy-and-executor#what-can-run-through-a-proxy), har også knappen Kør.

Konsollen er en betalt funktion, som er skjult på Free-planen, og den er styret af roller, så en administrator af organisationen bestemmer, hvem der ser den.

## Lås konfigurationen op

Konsollen læser maskiner, repositories og andre ressourcer fra det krypterede [konfigurationslager](/da/docs/config-storage) og dekrypterer dem i browseren.

- **Låst:** Du kan gennemse kommandokataloget og alle formularer.
- **Låst op:** Kommandoer kan køres, og vælgerne udfyldes fra konfigurationen. Lås op med en oplåsningsnøgle eller gendannelseskoden.

Én oplåsning gælder alle åbne faner, og konfigurationen forbliver låst op, når siden genindlæses. Hemmeligheder vises maskeret, og én værdi ad gangen afsløres i 2 minutter. Konfigurationen låses, når medlemmet beder om det, når medlemmet logger ud, eller efter den inaktivitetstid, medlemmet vælger (5 minutter til 4 timer, som standard 30 minutter), med en øvre grænse sat af organisationen. Når et team har flere konfigurationer, åbner konsollen teamets standardkonfiguration. Se [Konfigurationer pr. team](/da/docs/config-storage#configs-per-team).

## Kør en kommando

1. Find kommandoen i kataloget eller med kommandopaletten (Cmd-K eller Ctrl-K).
2. Udfyld formularen. Vælgerne viser maskiner, repositories, datastores, lagre, klynger, cloududbydere og backupstrategier, og du kan også skrive en værdi manuelt.
3. Klik på **Kør**. Hvor kommandoen spørger først, står spørgsmålet på siden under formularen ([Godkendelser](#approvals)). Kommandoen og nøglerne til de dele af konfigurationen, som tjenesten åbner til den, sendes krypteret til kommandotjenesten, og outputtet streames tilbage. Se [hvad den hostede kommandotjeneste åbner, og hvor længe](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopiér den tilsvarende CLI-kommandolinje, der vises på formularen, til en terminal eller et script.

En kørsel vises som et kort med dens trin og resultat under **Kørsel** og den udskrevne tekst under **Output**. En lang kommando fortsætter i baggrunden, og siden kan forlades. Hvis konfigurationen låses i mellemtiden, beder kortet om oplåsning og fortsætter derefter.

Vælgerne filtrerer afhængigt af hinanden: når du vælger en maskine, indsnævres repository-vælgeren til den, og en ref-bygger sammensætter `name:tag@machine`. Nogle vælgere kører en kommando live, for eksempel containere på en maskine.

Mange kommandoer, der ændrer konfigurationen, for eksempel `config set` eller `machine add`, kører også på kommandotjenesten. Tjenesten returnerer ændringen, og browseren kontrollerer og gemmer den. Kommandoer, der ikke kan køre der, for eksempel `config edit`, sendes til konsollens konfigurationseditor, hvor ændringen krypteres og pushes. Se [Proxy og executor](/da/docs/proxy-and-executor) for, hvilke kommandoer der køres eksternt.

## Skriv en kommando

Assistentens tekstfelt tager også imod kommandoer, både på sin egen side og i panelet ved siden af alle andre sider. En linje, der begynder med `rdc`, køres direkte, og ingen model bliver spurgt. Når man skriver `/`, åbnes en menu med kommandoerne og opskrifterne. Se [Kommandoer i tekstfeltet](/da/docs/ai-console#commands-in-the-text-box).

## Opskrifter

En opskrift fører gennem en opgave med ét spørgsmål ad gangen, for eksempel en første server, en kopi af en app eller en sikkerhedskopi med en test. Opskrifterne står over listen med alle kommandoer, under **Kom i gang**, i en tom chat og i menuen bag `/`.

1. Vælg en opskrift. Et kort fortæller, hvad den gør, hvilke kommandoer den kører her, og hvad der står tilbage bagefter.
2. Svar på hvert spørgsmål med **Ja** eller **Ikke nu**. Der spørges kun om det, der mangler på dette system, og hver kommando beder om de godkendelser, den altid kræver.
3. Til sidst tilbyder opskriften at slette det, den har lavet, eller at beholde det.

En opskrift fortsætter, når en anden side åbnes. **Ikke nu** afslutter den og nævner, hvad der er lavet indtil da.

## Godkendelser

En farlig kommando ændrer eller sletter data på en maskine eller et repository og kræver en godkendelse.

- **Sikker tilstand (standard).** Konsollen viser hele kommandoen og beder om ét tryk på godkendelsesnøglen, gyldigt for den kommando én gang. En kommando, der ødelægger noget, beder også om navnet på sit mål, skrevet i hånden.
- **Tillad med risiko.** Når organisationen har slået det til, kan et medlem aktivere det i 15 minutter til 8 timer. Et banner viser sluttidspunktet, og det slutter før tid, når konfigurationen låses.
- **Ikke omfattet.** Grand-repositories og sletning af hele repositories kræver også godkendelse, mens Tillad med risiko er slået til, og Tillad med risiko dækker ikke kommandoer, som en AI foreslår. AI'en spørger medlemmet før nogle trin, og andre trin kan køre uden et spørgsmål.

Som standard bruges adgangsnøglen til oplåsning også til at godkende. Se [Oplåsningsnøgler og godkendelsesnøgler](/da/docs/config-storage#unlock-keys-and-approval-keys).

## Tilføj en maskine

Kommandotjenesten opretter kun forbindelse til maskiner med en registreret værtsidentitet. For en ny maskine viser konsollen fingeraftrykket, og en administrator bekræfter det én gang. En ændret værtsnøgle afvises, indtil en administrator bekræfter den nye.

## Naviger

- **Kommandoer** i menuen rummer opskrifterne, en flise for hver slags ressource og alle kommandoer.
- **Ressourcesider** viser maskiner, repositories og jobs med tilknyttede kommandoer som handlinger.
- **[Kørsler](/da/docs/portal-runs)** gemmer kommandoerne fra de seneste 30 dage, så et resultat kan gennemgås, og en kommando kan køres igen.

## Relateret

- [Konfigurationslager](/da/docs/config-storage)
- [Proxy og executor](/da/docs/proxy-and-executor)
- [Sikkerhedsmodel](/da/docs/security-model)
