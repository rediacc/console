---
title: "Migratiegids"
description: "Verplaats een bestaand project, met zijn bestanden, Docker-diensten en databases, naar een versleutelde Rediacc-repository."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: nl
sourceHash: "4501bb7c04b05623"
---

# Migratiegids

Een bestaand project, op een traditionele server of een ontwikkelmachine, verhuist in zes stappen naar een versleutelde repository: de repository aanmaken, de bestanden uploaden, de eigenaar herstellen, een Rediaccfile toevoegen, het compose-bestand aanpassen en de diensten starten. Vereist zijn een geïnstalleerde [rdc-CLI](/nl/docs/installation) en een machine die [Machine instellen](/nl/docs/setup) heeft doorlopen.

Een repository bevat de app en zijn gegevens. Het besturingssysteem van de bronserver wordt niet verplaatst.

## Controleer eerst de app

`rdc repo import-check` controleert een app op de plek waar hij nu draait, en bereidt de verhuizing voor. De opdracht leest alleen: ze wijzigt niets op de bron, installeert daar niets en voert geen van de stappen uit die ze toont.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

De bron is een Linux-machine die de SSH-sleutel van de configuratie accepteert. Ze heeft geen `rdc machine setup` nodig. Zonder `-m` controleert de opdracht de computer waarop ze draait, en met `--path <dir>` controleert ze een broncodemap.

Het rapport begint met één regel per app met het oordeel:

| Oordeel | Betekenis |
|---------|---------|
| ready | Een repository accepteert het compose-bestand zoals het is |
| needs changes | Een repository accepteert het na de genoemde wijzigingen |
| needs a container first | De app draait buiten een container, of de broncode heeft geen Dockerfile |
| cannot be moved as it is | Een repository weigert een instelling die de app gebruikt, of de app draait alleen op Windows |
| unknown | Iets kon niet worden gelezen, en het rapport zegt wat |

Voor een app die klaar is of wijzigingen nodig heeft, krijgt u ook een repositorygrootte, een ontwerp van de Rediaccfile en de opdrachten van de verhuizing op volgorde. Het rapport noemt geheimen en toont nooit hun waarden. Het eindigt met wat niet is gecontroleerd. Met `-o json` leest een AI-agent hetzelfde rapport.

Een database mag niet bestand voor bestand worden gekopieerd terwijl ze schrijft. De stappen stoppen de app voor het kopiëren en starten hem daarna weer.

Een Windows-machine kan niet worden onderzocht. De opdracht meldt dat en toont in plaats daarvan een checklist. Met `--path` leest ze de .NET-projecten van een broncodemap en zegt ze welke daarvan op Linux kunnen draaien.

## 1. Maak een repository aan

Kies een grootte voor het project plus Docker-images en containergegevens.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Een gestopte repository vergroot u met `rdc repo resize`, een draaiende met `rdc repo expand`.

## 2. Upload de bestanden

Koppel de repository zonder diensten te starten, bekijk de overdracht vooraf en upload daarna.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Bij latere synchronisaties die precies met de lokale map moeten overeenkomen, voegt u `--mirror` toe. Dat verwijdert bestanden op de server die lokaal niet bestaan. Voer de opdracht eerst uit met `--dry-run`. Meer opties staan bij [Tools](/nl/docs/tools).

## 3. Herstel de eigenaar van de bestanden

Geüploade bestanden houden de eigenaar van de lokale gebruiker. Bestanden in een repository hebben één gemeenschappelijke eigenaar, zodat VS Code, terminals en tools allemaal dezelfde toegang hebben. Deze opdracht stelt die in:

```bash
rdc repo admin ownership my-project
```

Als er Docker-containers bestaan, herkent de opdracht hun beschrijfbare gegevensmappen en slaat ze die over, omdat diensten zoals MariaDB of Nextcloud hun bestanden onder eigen gebruikers beheren.

- Voer de opdracht uit na het uploaden.
- Voer die na de eerste `repo up` opnieuw uit als gegevensmappen moeten worden uitgesloten. Voordat er containers hebben gedraaid, wordt niets uitgesloten, en containers maken hun gegevens bij de eerste start opnieuw aan.
- `--uid <uid>` kiest een andere eigenaar voor oude bestanden. Houd voor nieuwe repository's de standaard aan.

## 4. Voeg een Rediaccfile toe

De `Rediaccfile` in de hoofdmap van het project bepaalt hoe diensten starten en stoppen.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Gebruik `renet compose --`, de opdracht van de Rediacc-agent op de machine, nooit `docker compose` of `sudo docker`. De wrapper voegt het hostnetwerk, adressen per dienst en servicedetectie toe, die repository's nodig hebben, en een kale `docker compose` wordt bij de validatie geweigerd. `sudo` laat bovendien `DOCKER_HOST` vallen, waardoor containers naar de systeemdaemon gaan. De details van de levenscyclus staan bij [Diensten](/nl/docs/services).

## 5. Pas het compose-bestand aan

Verwijder de `ports:`-toewijzingen en `network_mode`, en verbind diensten op naam. De details en een voorbeeld van voor en na staan bij [Compose-bestanden migreren](/nl/docs/migration-compose).

## 6. Start de diensten

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` koppelt de repository aan, start haar Docker-daemon en voert `up()` uit de Rediaccfiles uit. Wilt u dat diensten na een herstart van de server automatisch starten, voer dan `rdc repo admin autostart enable my-project` uit. Die opdracht bewaart een sleutel op de server, zodat iedereen met root de repository kan aankoppelen. Zie [Autostart bij het opstarten](/nl/docs/services-autostart).

## Databases en afhankelijkheden

Bij projecten met een database, zoals WordPress met MariaDB of een API met Redis, uploadt u de bestanden, voert u `repo up` uit zodat de containers hun gegevensmappen aanmaken, en herstelt u daarna de eigenaar van de bestanden. Een database die al gegevens bevat, stopt u op de bron voordat de bestanden worden gekopieerd, of u verhuist die met de eigen dumptool ervan. Sla `node_modules` over bij het uploaden en installeer de afhankelijkheden in `up()`.

## Problemen oplossen

| Symptoom | Oplossing |
|---------|-----|
| Geen toegang (permission denied) na het uploaden | Voer `rdc repo admin ownership my-project` uit |
| Een container werkt niet meer na het herstellen van de eigenaar | Stop met `rdc repo down`, verwijder de gegevensmap van die container en voer `rdc repo up` uit; de container maakt die opnieuw aan |
| Een container start niet | Lees `rdc repo logs my-project -c <container>` en controleer of de dienst via `renet compose` is gestart |

## Gerelateerd

- [Compose-bestanden migreren](/nl/docs/migration-compose)
- [Diensten](/nl/docs/services)
- [Regels van Rediacc](/nl/docs/rules-of-rediacc)
- [Back-up en herstel](/nl/docs/backup-restore)
