---
title: AI in het webportaal
description: "De AI-chat in het portaal: wat hij kan, wanneer hij vraagt voordat hij iets wijzigt en wanneer niet, de AI-providers, en verbruik en credits."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: nl
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Het webportaal heeft drie AI-pagina's: de chat met de assistent, de providerlijst waaruit de chat put, en een pagina met het modelgebruik en het saldo van de Rediacc AI-credits. De chat leest zijn AI-profiel uit de versleutelde configuratie, dus verzenden is uitgeschakeld zolang de configuratie vergrendeld is ([Configuratieopslag](/nl/docs/config-storage)).

**Wijzigt de chat dingen zonder te vragen?** Sommige dingen wel. Vóór sommige stappen vraagt hij goedkeuring en andere wijzigingen voert hij uit zonder vraag, zoals back-upsnapshots, forks en wijzigingen in een fork. De regels staan onder [Chat met de assistent](#assistant-chat).

## Chat met de assistent

De chat op **/account/console/ai** is een gesprek met een model dat de infrastructuur van de organisatie kan lezen en bedienen met dezelfde opdrachten als de [webconsole](/nl/docs/web-console). Het beantwoordt vragen zoals welke repository's draaien, wanneer elke back-up voor het laatst is uitgevoerd en of er iets niet gezond is, en handelt op basis van het antwoord.

1. Open de chat en typ een vraag of een instructie. Stoppen beëindigt een antwoord dat nog binnenkomt. [Opdrachten](#commands-in-the-text-box) gaan in hetzelfde vak.
2. Wilt u geen resource hoeven noemen, open dan de chat vanaf de pagina van een machine of repository. Die wordt als context meegegeven.
3. Kies eventueel het model en de inspanning. Beide komen standaard uit het providerprofiel en gelden voor het volgende bericht.
4. Controleer elke opdracht die de chat ter goedkeuring vasthoudt. De chat toont de volledige opdracht, en een goedkeuring voert die opdracht één keer uit. Voor sommige goedkeuringen moet u uw passkey aantikken. Gevaarlijk toestaan geldt niet voor opdrachten die de AI voorstelt ([Goedkeuringen](/nl/docs/config-storage#approvals)).

De AI kan zich vergissen. Ze vraagt goedkeuring vóór sommige stappen, en andere stappen kunnen zonder vraag worden uitgevoerd: ze leest logboeken en bestanden, maakt back-upsnapshots, maakt forks en voert in een fork wijzigingen uit die ongedaan kunnen worden gemaakt. Een shellopdracht die in een fork is toegestaan, kan daar bestanden verwijderen. Zorg voor een geteste back-up voordat u begint.

Bij een bewerkt bericht blijft de eerdere versie bewaard, en met de versiepijlen wisselt u tussen de versies. Gesprekken staan op volgorde van recent gebruik en kunnen worden vastgezet, heropend en verwijderd. Om een opgeslagen gesprek te openen moet de configuratie ontgrendeld zijn. De tokentellers naast een antwoord tonen de invoer- en uitvoertokens, en een creditlabel toont het saldo wanneer Rediacc AI de provider is.

## Opdrachten in het tekstvak

Het tekstvak van de chat neemt zowel opdrachten als woorden aan. Een opdracht wordt direct uitgevoerd, en er wordt geen model geraadpleegd. Dit werkt ook waar geen AI-provider is ingesteld.

1. Typ `rdc` en een spatie. Het vak verandert in een opdrachtregel met suggesties. Of typ `/` voor een menu met wat de chat kan, zoals de opdrachten, de recepten, de uitvoeringen, een nieuwe chat en hulp. Als u daarna doortypt, wordt ook een passende opdracht gevonden.
2. Druk op Enter om de regel uit te voeren. Een opdracht die een goedkeuring nodig heeft, vraagt die eerst, zoals overal in de console. Een regel waaraan iets ontbreekt, wordt niet uitgevoerd, en **Als formulier invullen** opent ter plekke het formulier.
3. Plak meerdere regels die elk met `rdc` beginnen om één lijst te krijgen. Die toont elke stap en wat er in de weg staat voordat de eerste wordt uitgevoerd, en de eerste die mislukt, stopt de rest.
4. Druk in het lege vak op de pijl omhoog om de laatste opdracht terug te halen.

Een bekende opdracht zonder `rdc` wordt alleen als opdracht voorgesteld. Met Enter gaat ze als woorden naar de assistent. **In plaats daarvan de assistent vragen** doet hetzelfde met een regel die met `rdc` begint.

**Leest de assistent deze opdrachten?** Met het volgende bericht wel: de opdracht en tot 4.000 tekens van de uitvoer gaan naar de AI-provider. Elke opdracht meldt dit, en met één druk houdt u ze voor de assistent verborgen. **Mijn opdrachten voor de assistent verbergen** in het instellingenmenu van de chat doet dit voor alle opdrachten van één persoon. Eigenaren en beheerders kunnen dit voor alle leden doen op de pagina met AI-providers.

Opdrachten die worden uitgevoerd terwijl er geen gesprek open is, staan onder **Mijn opdrachten**. De assistent leest ze nooit.

**Wat wordt er nu uitgevoerd?** Zolang een opdracht wordt uitgevoerd, ongezien is mislukt of op een antwoord wacht, meldt een klein teken naast de verzendknop dat. Een druk erop, of `/runs` in het lege vak, opent boven het vak een korte lijst van waaruit elke uitvoering te openen is. Op andere pagina's staat het teken naast de knop van de assistent. Alle uitvoeringen van de laatste 30 dagen staan onder [Uitvoeringen](/nl/docs/portal-runs).

## Instellingen van het portaal in de chat

De chat kan ook helpen met het portaal zelf. Hij antwoordt met knoppen en kaarten die de pagina tekent, en er wordt niets geopend of gewijzigd voordat u klikt.

1. **Een instelling zoeken.** Vraag waar een instelling staat, bijvoorbeeld "Waar voeg ik een lid toe?". Het antwoord heeft een knop **Laat zien** die de pagina opent en de instelling even omkadert. Als een rol een pagina niet kan openen, zegt de chat wie dat wel kan.
2. **Veiligheidstips krijgen.** Vraag "Wat zou ons veiliger maken?". Eigenaren en beheerders zien maximaal drie open punten van de [beveiligingschecklist](/nl/docs/organization-security), elk met een knop naar de bijbehorende pagina. De browser maakt deze lijst, en de AI ziet hem niet.
3. **Een persoonlijke instelling wijzigen.** Vraag om een andere taal van het portaal, een donker of licht thema, of om meldingen als pop-up aan of uit. Een kaart toont de oude en de nieuwe waarde. **Wijzigen** stelt die in, en **Ongedaan maken** zet de oude waarde terug.
4. **Een regel strenger maken.** Eigenaren en beheerders kunnen tweefactorauthenticatie voor iedereen verplichten, of een kortere tijd voor inactiviteit instellen. De kaart zegt eerst wie de regel raakt, en voor elke wijziging is een passkey nodig. Een regel versoepelen kan alleen op de eigen pagina.

De chat wijzigt geen leden, rollen, plannen, betalingen, wachtwoorden of de kluis. Hij noemt de pagina waar een persoon dat doet. Typ geen wachtwoorden, sleutels of herstelcodes in de chat, want de chat wordt opgeslagen.

## AI-providers

De lijst op **/account/console/ai-providers** bepaalt welke modellen de assistent kan gebruiken. Een provider is een profiel: een voorinstelling (zoals Anthropic of een eigen endpoint), een basis-URL, een model, een maximale uitvoergrootte en eventueel een standaardinspanning. Sleutels worden in de versleutelde configuratie geschreven, en de accountserver slaat ze alleen versleuteld op. Voor de chat opent de gehoste opdrachtdienst alleen de sleutel van de provider die in gebruik is, in zijn werkgeheugen ([wat de dienst opent, en hoe lang](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Met een self-hosted opdrachtdienst kan Rediacc ze niet openen.

1. Kies **Provider toevoegen**, vul het profiel in en sla op. Met Bewerken wijzigt u een bestaand profiel, en een lege sleutel behoudt de opgeslagen sleutel.
2. Kies **Testen**. Een echte aanroep moet een testtool gebruiken en antwoorden. Het resultaat toont geslaagd of mislukt met een reden, de HTTP-status, de vertraging en de waargenomen mogelijkheden (streaming, tools).
3. Kies **Als standaard instellen** om het profiel te bepalen waarmee de assistent start. **Verwijderen** haalt het uit de configuratie.

Providers gelden per configuratie. Providers van de organisatie gelden voor elk team zonder eigen providers, en providers van een team gaan voor dat team voor. Eigenaren en beheerders beheren de providers van de organisatie, en teambeheerders die van hun team. Het blok met het modelbeleid op dezelfde pagina beperkt welke modellen leden mogen gebruiken.

Bij elk bericht stuurt de assistent het model de taal van het portaal en de rol van de persoon die schrijft. Een eigenaar of beheerder kan inschakelen dat ook de naam van die persoon, de namen van diens teams en de naam van de organisatie worden verstuurd. In het begin staat dit uit. Om dit in te schakelen is een passkey nodig. E-mailadressen worden niet toegevoegd. Het model kan deze gegevens in een antwoord herhalen, en antwoorden worden met de chat opgeslagen.

## Rediacc AI

Rediacc AI is gepland voor het Enterprise-abonnement en nog niet beschikbaar. Daarmee heeft een organisatie geen eigen providersleutel nodig. Rediacc kiest het model, en de aanroepen worden met credits betaald. Het zal worden aangeboden bij het Enterprise-abonnement, in de landen die de provider van het model toestaat.

1. Zodra het beschikbaar is, opent een eigenaar of beheerder **/account/ai-credits** en aanvaardt voor de organisatie de tekst over Rediacc AI. Leden kunnen de tekst lezen.
2. De toestemming kan op dezelfde pagina of per e-mail naar [contact@rediacc.com](mailto:contact@rediacc.com) worden ingetrokken. Rediacc AI stopt dan voor de organisatie.

Anthropic Ireland, Limited beantwoordt de chat, en Cloudflare, Inc. geeft die door. Ze zijn subverwerkers van Rediacc, en de [Verwerkersovereenkomst](/nl/data-processing-agreement) noemt ze. Bekende geheimen worden eerst gemaskeerd; onbekende geheimen en persoonsgegevens niet. Geheimen met minder dan zes tekens worden niet altijd gemaskeerd. Gebruik Rediacc AI niet met bijzondere categorieën van persoonsgegevens (bijvoorbeeld gezondheidsgegevens) of informatie onder beroepsgeheim. De [privacyverklaring](/nl/privacy-policy) zegt hoe lang tekst en registraties worden bewaard.

## AI-verbruik en credits

De pagina op **/account/ai-credits**, te zien als het tabblad AI van de accountinstellingen, toont het modelgebruik en het saldo van de Rediacc AI-credits.

1. Kies een periode. Die bepaalt het tijdvenster van elke tabel.
2. Lees het gebruik per dag, per model en per lid: aanroepen, mislukte aanroepen, en invoer-, uitvoer- en gecachte tokens. Eigenaren en beheerders zien elk lid, en leden zien alleen hun eigen gebruik.
3. Kies **CSV exporteren** om de periode te downloaden.

Bij abonnementen met Rediacc AI toont de lijst met toegekende credits hoeveel er is toegekend, wanneer elke toekenning verloopt en de status ervan (actief, verlopen of terugbetaald). Een laag saldo wordt gemarkeerd, en credits worden via de ondersteuning toegevoegd. De pagina meldt het wanneer Rediacc AI voor de organisatie is uitgeschakeld of voor iedereen is gepauzeerd. Ook het gebruik met de eigen providersleutels van de organisatie verschijnt hier.

## Gerelateerd

- [Agentische werking](/nl/docs/agentic-operations)
- [Webconsole](/nl/docs/web-console)
- [Configuratieopslag](/nl/docs/config-storage)
