---
title: Beveiliging van de configuratieopslag
description: "Kan Rediacc opgeslagen wachtwoorden en sleutels lezen? Wat de configuratieopslag beschermt, wat niet en hoe u veelvoorkomende fouten oplost."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: nl
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Beveiliging van de configuratieopslag

Rediacc kan geen wachtwoorden, sleutels of andere waarden uit een opgeslagen configuratie lezen, omdat zijn server geen sleutel heeft die een configuratie opent. Voor een opdracht of chat die op de gehoste opdrachtdienst draait, ligt dat anders: die dienst opent de delen die hij nodig heeft voor beperkte tijd in zijn werkgeheugen ([wat hij opent, en hoe lang](/nl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

De configuratieopslag is zo gebouwd dat een inbraak in de opgeslagen gegevens van de server geen configuratie blootlegt. Een server die een gewijzigde webapp aanbiedt, is een ander geval. Deze pagina beschrijft wat wordt beschermd, wat geen enkel ontwerp kan tegenhouden en hoe u veelvoorkomende fouten oplost.

## Wat wordt beschermd

Opgeslagen configuraties blijven vertrouwelijk bij een inbraak op de server: die bevat geen organisatiesleutel, geen ontgrendelgeheim en geen privésleutel. Elke configuratie is gebonden aan haar opslag, team en versie, zodat de server er niet ongemerkt een kan verwisselen of wijzigen.

Standaard zijn teams gescheiden door **toegangscontrole aan de serverkant, niet door cryptografische isolatie**: één organisatiesleutel versleutelt de configuraties van alle teams, en de server dwingt af welke teams een lid mag lezen. Met [teamisolatie](/nl/docs/config-storage#team-isolation) heeft elk team een eigen sleutel; een organisatie daarop laten overstappen is in deze versie niet mogelijk.

## Wat geen enkel ontwerp kan tegenhouden

Ontwikkelaarstools in iemands eigen ontgrendelde browser, een script dat in de pagina draait terwijl die ontgrendeld is, een kwaadaardige webapp die door een niet-vertrouwde server wordt geleverd en browserextensies met toegang tot de pagina.

## Wat de server wel en niet kan

| De server kan | De server kan niet |
|---|---|
| Configuratie-id's, teams, versienummers, tijdstempels, blobgroottes, aantallen en typen van velden en IP-adressen van clients zien | Namen van machines, repository's of opslag (die zijn geblindeerd) of een configuratiewaarde zien |
| Het aantal verzegelde delen van een configuratie zien (elke machine, repository en AI-provider is een eigen deel, en dat geldt ook voor instellingen en sleutels), en zo zien dat een deel is toegevoegd of verwijderd | De naam van een deel zien |
| Configuraties en hun geschiedenis weigeren, vertragen of verwijderen | De inhoud van de ene configuratie als die van een andere leveren, of die bewerken, zonder dat het apparaat dit merkt |
| Een oude versie leveren aan een apparaat dat nooit een nieuwere heeft gezien | De CLI een versie leveren die ouder is dan een die ze al heeft gezien |
| Een versie voor u verbergen, of een kopie bewaren van een versie die u heeft gewist | De ene versie voor de andere laten doorgaan |

## In de browser

- De organisatiesleutel blijft binnen één achtergrondworker van de browser en kan niet worden geëxporteerd. Eén keer ontgrendelen geldt voor elk open tabblad.
- Geheimen worden gemaskeerd weergegeven, en er wordt telkens één waarde gedurende 2 minuten zichtbaar gemaakt.
- De configuratie wordt vergrendeld op verzoek, bij uitloggen of na de inactiviteitstijd die het lid kiest (5 minuten tot 4 uur, standaard 30 minuten), met een maximum dat de organisatie instelt. Een vergrendeling beëindigt ook opdrachtsessies en Gevaarlijk toestaan.

## Andere beveiligingen

- **Verwijderen vereist kennis.** Een vastgelegde waarde verwijderen kan alleen met bewijs dat de waarde bekend was, dus een agent met gedeeltelijke toegang kan niet ongemerkt velden laten vallen.
- **Roterende tokens.** Configuratietokens worden bij elk verzoek vervangen, zijn gebonden aan het IP-adres van het eerste gebruik en verlopen na 7 dagen zonder gebruik.
- **Verzegeld in rust.** De lokale cache en de tokenbestanden bevatten geheimen alleen als versleutelde tekst onder een sleutel in de sleutelhanger van het besturingssysteem, zodat een gekopieerd configuratiebestand of een back-up ze niet blootlegt zolang de verzegeling aanstaat (`rdc config seal off` en `REDIACC_SECRET_STORE=file` zetten die uit; zie [Aanmelden en synchroniseren](/nl/docs/config-storage-sync)).
- **Intrekking.** Als u een lid verwijdert, worden diens sleutels en tokens direct verwijderd. Wat het lid al heeft opgehaald, blijft op diens apparaat, en de volgende sleutelwissel zorgt dat de oude sleutel latere versies niet kan openen.

## Problemen oplossen

| Fout | Oorzaak | Oplossing |
|---|---|---|
| PRF not supported | De passkey kan geen PRF-geheim maken | Gebruik de passkey als goedkeuringssleutel en ontgrendel met een PRF-provider of met een telefoon via QR |
| X25519 not supported | Browser te oud | Werk bij naar Chrome 133+, Edge 133+, Firefox 130+ of Safari 17+ |
| Already configured | Er bestaat al een opslag voor de organisatie | Beheer die via `/account/config-storage` |
| Token expired | 7 dagen geen activiteit, of een netwerkwijziging | Voer `rdc auth login` of `rdc vault enable` uit |
| De configuratie komt terug in een oudere versie | De server gaf een oudere kopie terug dan het apparaat al had gezien | Probeer het opnieuw en meld het als het aanhoudt |
| Cannot remove last member | Dit zou de opslag voorgoed vergrendelen | Voeg eerst een ander lid toe |
| Approval refused | De opdracht is na de goedkeuring gewijzigd, of de goedkeuring is al gebruikt | Voer de opdracht opnieuw uit en keur die goed |

## Gerelateerd

- [Configuratieopslag](/nl/docs/config-storage)
- [Beveiligingsmodel](/nl/docs/security-model)
- [Proxy en executor](/nl/docs/proxy-and-executor)
