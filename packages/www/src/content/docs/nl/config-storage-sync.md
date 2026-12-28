---
title: Aanmelden en synchroniseren met de configuratieopslag
description: "Verbind de CLI met de configuratieopslag, ook op een server zonder browser (met een machinegeheim), lees offline en herstel versies."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: nl
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Aanmelden en synchroniseren

`rdc vault enable` verbindt de actieve CLI-configuratie met de versleutelde opslag. Na het verbinden synchroniseert de configuratie bij elke opdracht, werkt lezen offline en kunt u oude versies herstellen.

## De CLI verbinden

1. Log in met `rdc auth login`.
2. Voer `rdc vault enable` uit. De CLI toont een link en een **koppelcode** zoals `7KQ2-M9XD-P4RT`.
3. Open de link in een browser die met hetzelfde account is ingelogd en typ de koppelcode uit de terminal.
4. Ontgrendel met een ontgrendelsleutel.
5. De CLI slaat zijn apparaatsleutel op in de sleutelbos van het besturingssysteem en meldt dat het gelukt is.

Het verzoek verloopt na 10 minuten, en met Ctrl+C annuleert u het. De CLI en de browser praten nooit rechtstreeks met elkaar, dus dit werkt op een server zonder browser, in WSL met de browser op Windows of met een telefoon. Bij een verwisselde link klopt de koppelcode niet en wordt er niets vrijgegeven.

Als de opslag leeg is, vult de opdracht die vanuit de lokale configuratie en haalt ze de inhoud weer op, om te bewijzen dat beide richtingen werken. Als de kopie op de server nog leeg is, zoals na het eerste instellen in het portaal, biedt de CLI aan om de lokale configuratie daarheen te uploaden. Als de opslag al inhoud heeft, vergelijkt de opdracht die met de lokale configuratie en breekt ze af bij een echt verschil, tenzij u `--force` meegeeft. `--config-id <id>` koppelt aan een bestaande configuratie.

## Servers zonder scherm

Een server of CI-runner zonder browser meldt zich aan met een machinegeheim.

1. Maak het geheim aan op de pagina **Machinegeheimen** terwijl de opslag ontgrendeld is. Het `RM1-`-geheim wordt één keer getoond met zijn id en geldt voor het team dat in het portaal is geselecteerd.
2. Maak een API-token met het recht `config:enroll` voor hetzelfde team. Een token van een ander team kan het geheim niet aanmelden.
3. Meld aan:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Het geheim komt uit `REDIACC_MACHINE_SECRET`, anders uit de standaardinvoer, anders uit een verborgen invoerveld, en is nooit een argument op de opdrachtregel. Een machinegeheim handelt als het lid dat het heeft aangemaakt. Als u het intrekt, zijn nieuwe aanmeldingen niet meer mogelijk en werken de bijbehorende tokens niet meer.

## Offline lezen en schrijven

- **Lezen werkt offline** vanuit een versleutelde cache, met een waarschuwing over verouderde gegevens die de versie en tijd van de cache noemt.
- **Voor schrijven is de server nodig.** Zonder server mislukt het schrijven en verandert er niets. Een opdracht die is geslaagd, betekent dat de wijziging op de server staat.
- **Gelijktijdige bewerkingen** vanaf twee machines worden samengevoegd door ophalen, opnieuw toepassen en versturen, zodat een gelijktijdige bewerking elders niet wordt overschreven.
- **Een lokale configuratie** zonder blok `remote` werkt volledig offline.

## Verzegelde lokale cache
Een configuratie met remote ingeschakeld is standaard verzegeld op de schijf. Elk geheim in het cachebestand wordt versleuteld opgeslagen met een willekeurige sleutel die in de sleutelbos van het besturingssysteem staat (Secret Service, Keychain, DPAPI of de sleutelbos van de Linux-kernel). Openbare velden zoals de namen van machines en repository's blijven leesbaar, dus voor een lijst daarvan is geen sleutel nodig.

- **Verzegelen gebeurt bij de volgende schrijfactie.** Een bestaande remote-configuratie wordt verzegeld wanneer ze de volgende keer wordt opgeslagen, ook bij het verversen van de cache, en de `.bak`-kopie wordt overschreven met de verzegelde bytes. Een lokale configuratie wordt niet op deze manier verzegeld.
- **Optioneel hoofdwachtwoord.** `rdc config master-password set` voegt een wachtwoord toe naast de sleutel uit de sleutelbos, en `change` en `remove` beheren het. Het wachtwoord wordt ingevoerd op een prompt of gelezen uit `--password-file`, nooit uit een optie met een waarde.
- **Uitschakelen.** `rdc config seal off` houdt een configuratie onverzegeld, `rdc config seal on` verzegelt die weer en `rdc config seal status` toont de status.
- **Als de sleutel uit de sleutelbos verloren gaat**, bijvoorbeeld na een herstart die de sleutelbos van de Linux-kernel leegmaakt, haalt de CLI de configuratie opnieuw uit de opslag, verzegelt die met een nieuwe sleutel en toont één melding. Offline blijft het tonen van lijsten werken en vraagt het lezen van een geheim om `rdc vault refresh`. Het opgeslagen API-token kan na het verlies van de sleutel niet worden gelezen, dus voer `rdc auth login` uit.
- **`REDIACC_SECRET_STORE=file` schakelt verzegelen uit.** De sleutel zou onversleuteld naast de configuratie staan, dus schrijfacties gaan onverzegeld door met een melding, en `rdc config seal on` mislukt.
- **De opslag uitschakelen** met `rdc vault disable` of `--local` heft de verzegeling van de configuratie op en verwijdert het item uit de sleutelbos.

## Wat wordt gesynchroniseerd

Alles in een configuratie wordt gesynchroniseerd, behalve deze velden die aan het apparaat gebonden zijn: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` en `account.e2ePublicKey`.

## Versies en herstel

De server bewaart de laatste 50 versies van elke configuratie.

```bash
rdc vault versions
rdc vault restore <version>
```

Een herstel publiceert de oude inhoud als nieuwe versie boven op de huidige, en elk apparaat ontvangt die bij de volgende keer ophalen. `rdc vault status` toont de verbinding en `rdc vault disable` verbreekt die.

## Gerelateerd

- [Configuratieopslag](/nl/docs/config-storage)
- [Sleutels en herstel](/nl/docs/config-storage-keys)
- [Opbouw van de configuratie](/nl/docs/architecture-config)
