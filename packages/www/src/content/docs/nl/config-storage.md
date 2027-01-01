---
title: Configuratieopslag
description: Versleutelde synchronisatie van CLI-configuraties tussen apparaten en teamleden, met ontgrendelsleutels, goedkeuringen en configuraties per team
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: nl
sourceHash: "3e4b39aca00657ee"
---

# Configuratieopslag

De configuratieopslag houdt de CLI-configuraties van een organisatie gelijk tussen apparaten en teamleden. Configuraties worden vóór het uploaden op het apparaat versleuteld. De server bewaart dus alleen versleutelde tekst en heeft nooit een sleutel die er een opent. Op de pagina [Beveiliging](/nl/docs/config-storage-security) staat waartegen dat beschermt en waartegen niet.

## Hoe het werkt

- **Organisatiesleutel.** Eén sleutel versleutelt de configuraties van alle teams, tenzij [teamisolatie](#team-isolation) is ingeschakeld. Elk lid heeft een verzegelde kopie.
- **Manieren om te ontgrendelen.** Een ontgrendelsleutel, dat is een passkey die de kluis opent, of de herstelcode. Met elk van beide opent u de configuratie.
- **Goedkeuringssleutels.** Elke passkey. Die ondertekent gevaarlijke opdrachten en opent nooit de configuratie.

Ontgrendelen gaat per apparaat. Na één ontgrendeling is voor het dagelijkse werk met de CLI geen passkeybevestiging nodig.

## Instellen

Vereisten: tweefactorauthenticatie op het account, een passkeyprovider met PRF-ondersteuning (of een telefoon via QR-code) en Chrome 133+, Edge 133+, Firefox 130+ of Safari 17+.

1. Open **Kluis** in de instellingen van het portaal en klik op **De kluis instellen**.
2. Registreer een ontgrendelsleutel en klik op **Configuratieopslag aanmaken**.
3. Bewaar de **herstelset**. Zonder herstelset wordt de installatie niet voltooid.
4. Voeg op een ander apparaat een aparte goedkeuringssleutel toe, zodat goedkeuringen blijven werken als één apparaat verloren gaat.
5. Koppel de CLI:

```bash
rdc vault enable
```

De opdracht toont een link en een koppelcode. Open de link in een browser die met hetzelfde account is ingelogd, bevestig de code en ontgrendel. De details staan in [Aanmelden en synchroniseren](/nl/docs/config-storage-sync).

## Ontgrendelsleutels en goedkeuringssleutels

Standaard doet één passkey beide taken als die kan ontgrendelen. Een lid of de hele organisatie kan een aparte goedkeuringssleutel verplichten. De compatibiliteit van passkeys en de herstelset staan op [Sleutels en herstel](/nl/docs/config-storage-keys).

## Goedkeuringen

Een gevaarlijke opdracht wijzigt of verwijdert gegevens op een machine of repository.

- **Veilige modus (standaard).** Elke gevaarlijke opdracht vraagt om één bevestiging met de goedkeuringssleutel, eenmaal geldig voor die opdracht.
- **Gevaarlijk toestaan.** Standaard uit. Een eigenaar of beheerder schakelt het in voor de organisatie, daarna zet een lid het aan voor 15 minuten tot 8 uur. Tot het eindigt, staat er een banner.
- **Valt er niet onder.** Ook als Gevaarlijk toestaan aanstaat, wordt voor grand-repository's en het verwijderen van een hele repository om bevestiging gevraagd, en Gevaarlijk toestaan geldt niet voor opdrachten die een AI voorstelt. De AI vraagt het lid om goedkeuring vóór sommige stappen, en andere stappen kunnen zonder vraag worden uitgevoerd.

## Configuraties per team

Een organisatie-instelling bepaalt hoeveel configuraties een team mag hebben. Een eigenaar of beheerder wijzigt die op de pagina Kluis en bevestigt daarbij de eigen identiteit.

| Instelling | Gedrag |
|---|---|
| **Eén** (standaard) | Elk team heeft één configuratie. |
| **Meerdere** | Een team mag er meer dan één hebben. |

- Organisaties die al meerdere configuraties voor een team hadden, beginnen op **Meerdere**. Terugschakelen naar **Eén** wordt geweigerd zolang een team er meer dan één heeft.
- De eerste configuratie van een team is de **standaard**, en de console opent die. Als u de standaard verwijdert, wordt de oudste overgebleven configuratie van het team de standaard.
- Onder **Eén** biedt `rdc vault enable` op een team dat al een configuratie heeft, aan om daaraan te koppelen. Zonder terminal eindigt de opdracht met een fout die het id van de configuratie noemt. Voer de opdracht opnieuw uit met `--config-id <id>` om te koppelen.

## Configuraties een naam geven

Een configuratie kan een naam hebben, zoals `prod-eu`. De naam wordt in de browser of CLI versleuteld vóór het uploaden. De server bewaart dus alleen versleutelde tekst en leest de naam nooit. Namen zijn uniek binnen een team, worden vergeleken zonder te letten op hoofdletters of extra spaties en zijn 1 tot 64 tekens lang. Een configuratie zonder naam toont haar korte id.

```bash
rdc vault enable --name prod-eu
```

- **Bestaande naam.** De CLI koppelt aan de configuratie met die naam in het team, zonder vraag.
- **Nieuwe naam.** De CLI maakt een configuratie met die naam aan.
- **Bezette naam.** De opdracht stopt en noemt het id van de bestaande configuratie. Kies een andere naam, of geef `--config-id <id>` mee om te koppelen.
- **Standaard.** Zonder `--name` wordt de naam van de lokale configuratie gebruikt.

In het portaal geeft **Naam geven** een naamloze configuratie een label en verandert hernoemen dat label. Bij een sleutelwijziging wordt elke naam opnieuw versleuteld.

## Wijzigingen van andere leden
<!-- proof: config-change-toast -->

Wanneer een ander lid wijzigingen pusht, merkt het portaal de nieuwe versie binnen vijf minuten op, of meteen wanneer het venster de focus krijgt, en elke lezer ziet wie die versie heeft geschreven.

- **Melding.** Een ontgrendeld portaal laadt de nieuwere versie vanzelf en toont een melding zoals `v43 by <name>, 2 min ago: machines/x changed`, met de eerste twee gewijzigde paden en het aantal overige. Een eigen wijziging, gemaakt op een andere computer of met de CLI, verschijnt als `v43 by you, outside this tab`. Als de naam niet bekend is, staat er `a member of the organization`.
- **Vergrendeld.** Een vergrendeld portaal laadt niets en toont `Config changed (v43 by <name>). Unlock to load.`, eenmaal per versie, met dezelfde woorden bij een eigen wijziging.
- **Samenvoegen in de editor.** De configuratie-editor overschrijft nooit niet-opgeslagen wijzigingen. Er verschijnt een banner dat er een nieuwere versie is, en bij het opslaan wordt samengevoegd: bewerkingen van verschillende velden worden gecombineerd, en een veld dat aan beide kanten is gewijzigd, komt in een lijst, zodat u per regel uw bewerking kunt houden of de andere versie kunt overnemen. Opslaan blijft uitgeschakeld totdat voor elke regel is gekozen en het resultaat de schemacontrole doorstaat.
- **CLI.** `rdc vault status` toont de versie in de cache en de versie op de server, met wie die schreef en wanneer. Offline toont de opdracht `serverVersion: unknown`. Een push die na drie pogingen nog steeds conflicteert, noemt de serverversie en de auteur en verwijst naar `rdc vault refresh`.

## Teamisolatie
<!-- proof: config-isolation -->

Standaard delen de configuraties van alle teams één organisatiesleutel, en de server bepaalt wie welk team leest. Met teamisolatie ingeschakeld heeft elk team een eigen configuratieopslag en een eigen sleutel, zodat een lid van het ene team geen sleutel heeft voor de configuraties van een ander team.

Een organisatie laten overstappen op één opslag per team is in deze versie niet mogelijk. Een organisatie die eerder is overgestapt, behoudt haar teamopslagen en kan terug.

### Wat leden zien

- **Portaal.** Bij de volgende ontgrendeling worden de opslagen van de teams van het lid geopend. Wanneer het lid een opslag voor het eerst opent, vraagt het portaal om de bijbehorende kluiscode, die een eigenaar of beheerder telefonisch of persoonlijk voorleest.
- **CLI.** De eerste opdracht na de wijziging meldt dat de configuratie is verplaatst. Heeft het apparaat al toegang tot de opslag van het team, dan volstaat het de opdracht opnieuw uit te voeren. Anders toont het bericht de opdracht `rdc vault enable` die moet worden uitgevoerd.

### Uitschakelen

Alleen een eigenaar kan dit doen, op `/account/config-storage/isolation` in het portaal met **Teamisolatie uitschakelen**. De browser zet elke opgeslagen versie terug in de opslag van de organisatie en verwijdert de teamopslagen. De eigenaar typt eerst de code in van elk lid dat alleen een teamopslag had. De pagina toont daarna de link waarmee die leden de opslag van de organisatie openen.

Teamconfiguraties zijn alleen-lezen totdat de verplaatsing klaar is. Als het tabblad wordt gesloten, opent u de pagina opnieuw: die gaat verder met de teams die overblijven.

### Waartegen het niet beschermt

- **Eerdere kopieën.** Wie de organisatiesleutel vóór de wijziging had, kan nog steeds kopieën openen die daarvóór zijn gemaakt, zoals een offline cache of een back-up. Isolatie beschermt wat daarna wordt geschreven.
- **De configuratie op organisatieniveau.** Die is niet geïsoleerd, dus een geheim dat een bepaald team niet mag zien, hoort er niet in.
- **Eigenaren en beheerders.** Zij kunnen de opslag van elk team openen.
- **Een vijandige server.** Die levert de code van het portaal en zou dus kunnen lezen wat de browser ontsleutelt.

Na de wijziging [wijzigt u de organisatiesleutel](/nl/docs/config-storage-keys#change-the-organization-key), zodat de oude sleutel van voormalige leden de configuratie op organisatieniveau niet meer opent.

## Nog niet beschikbaar

- Een andere standaardconfiguratie kiezen vanuit het portaal.
- Een organisatie laten overstappen op één configuratieopslag per team.

## Gerelateerd

- [Sleutels en herstel](/nl/docs/config-storage-keys), passkeys, herstelset, leden en sleutelwijziging
- [Aanmelden en synchroniseren](/nl/docs/config-storage-sync), aanmelden zonder scherm, offline lezen, versies
- [Beveiliging](/nl/docs/config-storage-security), bescherming, grenzen en probleemoplossing
- [Beveiligingsmodel](/nl/docs/security-model), wie wat kan zien
- [Webconsole](/nl/docs/web-console), ontgrendelen in de browser
