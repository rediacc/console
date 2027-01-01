---
title: AI i webportalen
description: "AI-chatten i portalen: hvad den kan, hvornår den spørger, før den ændrer noget, og hvornår ikke, AI-udbyderne samt forbrug og kreditter."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: da
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Webportalen har tre AI-sider: chatten med assistenten, listen over udbydere, som chatten bruger, og en side, der viser modelforbruget og saldoen for Rediacc AI-kreditter. Chatten henter sin AI-profil fra den krypterede konfiguration, så du kan ikke sende beskeder, mens konfigurationen er låst ([Konfigurationslager](/da/docs/config-storage)).

**Ændrer chatten noget uden at spørge?** Ja, noget. Den spørger før nogle trin og foretager andre ændringer uden et spørgsmål, for eksempel backup-snapshots, forks og ændringer i en fork. Reglerne står under [Assistentchat](#assistant-chat).

## Assistentchat

Chatten på **/account/console/ai** er en samtale med en model, der kan læse og betjene organisationens infrastruktur med de samme kommandoer som [webkonsollen](/da/docs/web-console). Den kan for eksempel svare på, hvilke repositories der kører, hvornår den enkelte sikkerhedskopiering sidst kørte, og om noget ikke fungerer, som det skal, og den handler ud fra svaret.

1. Åbn chatten, og skriv et spørgsmål eller en instruktion. Stop afbryder et svar, der stadig streames. [Kommandoer](#commands-in-the-text-box) skrives i det samme felt.
2. Åbn chatten fra siden for en maskine eller et repository, hvis du ikke vil skrive navnet på ressourcen. Så vedhæftes den som kontekst.
3. Vælg eventuelt model og indsats. Begge har udbyderprofilen som standard og gælder for den næste besked.
4. Kontrollér hver kommando, som chatten holder tilbage til godkendelse. Chatten viser hele kommandoen, og en godkendelse kører den kommando én gang. Nogle godkendelser kræver et tryk med adgangsnøglen. Tillad med risiko dækker ikke kommandoer, som AI'en foreslår ([Godkendelser](/da/docs/config-storage#approvals)).

AI'en kan tage fejl. Den spørger før nogle trin, og andre trin kan køre uden et spørgsmål: den læser logfiler og filer, tager backup-snapshots, laver forks og foretager ændringer i en fork, som kan fortrydes. En shell-kommando, der er tilladt i en fork, kan slette filer dér. Sørg for at have en afprøvet sikkerhedskopi, før du går i gang.

En redigeret besked bevarer den tidligere version, og versionspilene skifter mellem forgreningerne. Samtaler vises efter seneste brug og kan fastgøres, genåbnes og slettes. Konfigurationen skal være låst op, før en gemt samtale kan åbnes. Tokentællere ved et svar viser input- og outputtokens, og en kreditmarkering viser saldoen, når Rediacc AI er udbyder.

## Kommandoer i tekstfeltet

Chattens tekstfelt tager imod både kommandoer og ord. En kommando køres direkte, og ingen model bliver spurgt. Det virker også, hvor der ikke er sat nogen AI-udbyder op.

1. Skriv `rdc` og et mellemrum. Feltet bliver til en kommandolinje med forslag. Eller skriv `/` for at få en menu over det, chatten kan, for eksempel kommandoerne, opskrifterne, kørslerne, en ny chat og hjælp. Skriver man videre, findes der også en passende kommando.
2. Tryk på Enter for at køre linjen. En kommando, der kræver en godkendelse, spørger først, ligesom alle andre steder i konsollen. En linje, hvor noget mangler, køres ikke, og **Udfyld som formular** åbner dens formular på stedet.
3. Indsæt flere linjer, der hver begynder med `rdc`, for at få én liste. Den viser hvert trin og hvad der står i vejen, før det første køres, og det første, der fejler, stopper resten.
4. Tryk på pil op i det tomme felt for at hente den seneste kommando frem igen.

En kendt kommando uden `rdc` bliver kun tilbudt som kommando. Enter sender den til assistenten som ord. **Spørg assistenten i stedet** gør det samme med en linje, der begynder med `rdc`.

**Læser assistenten disse kommandoer?** Med den næste besked, ja: kommandoen og op til 4.000 tegn af dens output sendes til AI-udbyderen. Hver kommando oplyser det, og ét tryk holder den skjult for assistenten. **Hold mine kommandoer skjult for assistenten** i chattens indstillingsmenu gør det for alle en persons kommandoer. Ejere og administratorer kan gøre det for alle medlemmer på siden med AI-udbydere.

Kommandoer, der køres, mens ingen samtale er åben, står under **Mine kommandoer**. Assistenten læser dem aldrig.

**Hvad kører lige nu?** Mens en kommando kører, er fejlet uden at være set eller venter på et svar, viser et lille tegn ved siden af send-knappen det. Et tryk på tegnet, eller `/runs` i det tomme felt, åbner en kort liste over feltet, hvorfra hver kørsel kan åbnes. På andre sider sidder tegnet ved siden af assistentens knap. Alle kørsler fra de seneste 30 dage står under [Kørsler](/da/docs/portal-runs).

## Portalindstillinger i chatten

Chatten kan hjælpe med selve portalen. Den svarer med knapper og kort, som siden tegner, og intet åbnes eller ændres, før der klikkes.

1. **Find en indstilling.** Spørg, hvor en indstilling er, for eksempel „Hvor tilføjer jeg et medlem?“. Svaret har knappen **Vis mig**, som åbner siden og sætter en ramme om indstillingen et øjeblik. Når en rolle ikke kan åbne en side, siger chatten, hvem der kan.
2. **Få sikkerhedsråd.** Spørg „Hvad ville gøre os mere sikre?“. Ejere og administratorer ser højst tre åbne punkter fra [sikkerhedstjeklisten](/da/docs/organization-security), hver med en knap til den tilhørende side. Det er browseren, der laver listen, og AI'en ser den ikke.
3. **Skift en personlig indstilling.** Bed om et andet portalsprog, et mørkt eller lyst udseende, eller om at slå popup-meddelelser til eller fra. Et kort viser den gamle og den nye værdi. **Skift** indstiller den, og **Fortryd** sætter den gamle værdi tilbage.
4. **Gør en regel strengere.** Ejere og administratorer kan kræve tofaktorgodkendelse for alle eller indstille en kortere tid for inaktivitet. Kortet fortæller først, hvem reglen rammer, og hver ændring kræver en adgangsnøgle. En regel kan kun lempes på dens egen side.

Chatten ændrer ikke medlemmer, roller, planer, betalinger, adgangskoder eller boksen. Den nævner den side, hvor en person gør det. Skriv ikke adgangskoder, nøgler eller gendannelseskoder i chatten, for chatten bliver gemt.

## AI-udbydere

Listen på **/account/console/ai-providers** bestemmer, hvilke modeller assistenten kan bruge. En udbyder er en profil: en forudindstilling (for eksempel Anthropic eller et brugerdefineret endpoint), en basis-URL, en model, en maksimal outputstørrelse og eventuelt en standardindsats. Nøgler skrives til den krypterede konfiguration, og kontoserveren gemmer dem kun i krypteret form. Til chatten åbner den hostede kommandotjeneste kun nøglen til den udbyder, der er i brug, i sin arbejdshukommelse ([hvad den åbner, og hvor længe](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Med en selvhostet kommandotjeneste kan Rediacc ikke åbne dem.

1. Vælg **Tilføj udbyder**, udfyld profilen, og gem. Rediger ændrer en eksisterende profil, og et tomt nøglefelt beholder den gemte nøgle.
2. Vælg **Test**. Et rigtigt kald skal bruge et testværktøj og svare. Resultatet viser, om testen bestod eller mislykkedes, med en årsag, HTTP-status, svartid og de konstaterede funktioner (streaming, værktøjer).
3. Vælg **Brug som standard** for at angive den profil, assistenten starter med. **Fjern** sletter den fra konfigurationen.

Udbydere gælder for en konfiguration. Organisationens udbydere gælder for alle teams, der ikke har deres egne, og et teams udbydere går forud for det pågældende team. Ejere og administratorer styrer organisationens udbydere, og teamadministratorer styrer deres teams udbydere. Blokken med modelpolitik på samme side begrænser, hvilke modeller medlemmerne må bruge.

Med hver besked sender assistenten portalens sprog og rollen for den, der skriver, til modellen. En ejer eller administrator kan slå til, at personens navn, navnene på personens teams og navnet på organisationen også sendes. Dette er slået fra fra start. Det kræver en adgangsnøgle at slå det til. E-mailadresser tilføjes ikke. Modellen kan gentage disse oplysninger i et svar, og svar gemmes med chatten.

## Rediacc AI

Rediacc AI er planlagt for Enterprise-planen og ikke tilgængelig endnu. Med den behøver en organisation ingen egen udbydernøgle. Rediacc vælger modellen, og kaldene betales med kreditter. Den vil blive tilbudt med Enterprise-planen i de lande, som udbyderen af modellen tillader.

1. Når den er tilgængelig, åbner en ejer eller administrator **/account/ai-credits** og accepterer teksten om Rediacc AI for organisationen. Medlemmer kan læse teksten.
2. Samtykket kan trækkes tilbage på samme side eller med en e-mail til [contact@rediacc.com](mailto:contact@rediacc.com). Så stopper Rediacc AI for organisationen.

Anthropic Ireland, Limited besvarer chatten, og Cloudflare, Inc. sender den videre. De er underdatabehandlere for Rediacc, og [databehandleraftalen](/da/data-processing-agreement) nævner dem. Kendte hemmeligheder maskeres først; ukendte hemmeligheder og personoplysninger maskeres ikke. Hemmeligheder med færre end seks tegn maskeres ikke altid. Brug ikke Rediacc AI med særlige kategorier af personoplysninger (for eksempel helbredsoplysninger) eller oplysninger underlagt faglig tavshedspligt. [Privatlivspolitikken](/da/privacy-policy) angiver, hvor længe tekst og registreringer opbevares.

## AI-forbrug og kreditter

Siden på **/account/ai-credits**, som vises som fanen AI i kontoindstillingerne, viser modelforbruget og saldoen for Rediacc AI-kreditter.

1. Vælg en periode. Den styrer tidsrummet for alle tabeller.
2. Se forbruget pr. dag, pr. model og pr. medlem: kald, mislykkede kald samt input-, output- og cachede tokens. Ejere og administratorer ser alle medlemmer, og medlemmer ser kun deres eget forbrug.
3. Vælg **Eksportér CSV** for at downloade perioden.

På planer, der omfatter Rediacc AI, viser kreditpuljerne, hvad der er tildelt, hvornår hver pulje udløber, og dens status (aktiv, udløbet eller tilbagebetalt). En lav saldo markeres, og kreditter tilføjes gennem support. Siden viser det, når Rediacc AI er slået fra for organisationen eller sat på pause for alle. Forbrug på organisationens egne udbydernøgler vises også her.

## Relateret

- [Agentisk drift](/da/docs/agentic-operations)
- [Webkonsol](/da/docs/web-console)
- [Konfigurationslager](/da/docs/config-storage)
