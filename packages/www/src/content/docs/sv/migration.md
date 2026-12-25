---
title: "Migreringsguide"
description: "Flytta ett befintligt projekt, med filer, Docker-tjänster och databaser, till ett krypterat Rediacc-repository."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: sv
sourceHash: "4501bb7c04b05623"
---

# Migreringsguide

Ett befintligt projekt, på en traditionell server eller en utvecklingsmaskin, flyttas in i ett krypterat repository i sex steg: skapa repositoryt, ladda upp filerna, rätta ägarskapet, lägg till en Rediaccfile, anpassa compose-filen och starta tjänsterna. Du behöver [rdc CLI](/sv/docs/installation) installerat och en maskin som är förberedd enligt [Konfigurera en maskin](/sv/docs/setup).

Ett repository rymmer appen och dess data. Källserverns operativsystem flyttas inte.

## Kontrollera appen först

`rdc repo import-check` kontrollerar en app där den körs i dag och förbereder flytten. Kommandot läser bara: det ändrar inget på källan, installerar inget där och kör inga av stegen det skriver ut.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Källan är en Linux-maskin som godtar konfigurationens SSH-nyckel. Den behöver ingen `rdc machine setup`. Utan `-m` kontrollerar kommandot datorn det körs på, och `--path <dir>` kontrollerar ett källkodsträd.

Rapporten börjar med en rad för varje app och dess utslag:

| Utslag | Betydelse |
|---------|---------|
| ready | Ett repository godtar compose-filen som den är |
| needs changes | Ett repository godtar den efter de uppräknade ändringarna |
| needs a container first | Appen körs utanför en container, eller så saknar källkoden en Dockerfile |
| cannot be moved as it is | Ett repository vägrar en inställning som appen använder, eller så körs appen bara på Windows |
| unknown | Något gick inte att läsa, och rapporten säger vad |

En app med utslaget ready eller needs changes får också en storlek för repositoryt, ett utkast till Rediaccfile och kommandona för flytten i ordning. Rapporten nämner hemligheter vid namn och visar aldrig deras värden. Den avslutas med vad som inte har kontrollerats. Med `-o json` läser en AI-agent samma rapport.

En databas får inte kopieras fil för fil medan den skriver. Stegen stoppar appen för kopieringen och startar den igen efteråt.

En Windows-maskin går inte att inspektera. Kommandot säger det och skriver i stället ut en checklista. Med `--path` läser det .NET-projekten i ett källkodsträd och talar om vilka av dem som kan köras på Linux.

## 1. Skapa ett repository

Välj en storlek som räcker för projektet samt Docker-avbildningar och containerdata.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Ett stoppat repository kan förstoras med `rdc repo resize`, och ett som körs med `rdc repo expand`.

## 2. Ladda upp filerna

Montera repositoryt utan att starta tjänsterna, förhandsgranska överföringen och ladda sedan upp.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Vid senare synkroniseringar som måste stämma exakt med den lokala katalogen lägger du till `--mirror`, som tar bort filer på servern som inte finns lokalt. Kör först med `--dry-run`. Fler alternativ finns i [Verktyg](/sv/docs/tools).

## 3. Rätta filägarskapet

Uppladdade filer har den lokala användarens ägarskap. Filerna i ett repository har en gemensam ägare, så att VS Code, terminaler och verktyg alla har samma åtkomst. Det här kommandot sätter den:

```bash
rdc repo admin ownership my-project
```

När det finns Docker-containrar hittar kommandot deras skrivbara datakataloger och hoppar över dem, eftersom tjänster som MariaDB eller Nextcloud äger sina filer under egna användare.

- Kör det efter uppladdningen.
- Kör det igen efter första `repo up` om datakatalogerna ska undantas. Innan containrarna har körts undantas ingenting, och containrarna återskapar sina data vid första starten.
- `--uid <uid>` väljer en annan ägare för äldre filer. Behåll standardvärdet för nya repositoryn.

## 4. Lägg till en Rediaccfile

`Rediaccfile` i projektets rot anger hur tjänsterna startar och stoppar.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Använd `renet compose --`, kommandot i Rediacc-agenten på maskinen, aldrig `docker compose` eller `sudo docker`. Det kommandot lägger till värdnätverket, adresserna per tjänst och tjänsteupptäckten som repositoryn förlitar sig på, och ett direkt anrop av `docker compose` avvisas vid valideringen. `sudo` tappar dessutom `DOCKER_HOST`, så att containrarna hamnar hos systemets daemon. Detaljer om livscykeln finns i [Tjänster](/sv/docs/services).

## 5. Anpassa compose-filen

Ta bort `ports:`-mappningar och `network_mode`, och anslut tjänsterna med namn. Detaljerna och ett exempel före och efter finns i [Migrera compose-filer](/sv/docs/migration-compose).

## 6. Starta tjänsterna

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` monterar repositoryt, startar dess Docker-daemon och kör `up()` från Rediaccfile-filerna. Vill du att tjänsterna startar automatiskt efter en omstart av servern kör du `rdc repo admin autostart enable my-project`, som sparar en nyckel på servern. Därmed kan alla som har root-åtkomst montera repositoryt. Se [Autostart vid uppstart](/sv/docs/services-autostart).

## Databaser och beroenden

För projekt med en databas, till exempel WordPress med MariaDB eller ett API med Redis: ladda upp filerna, kör `repo up` så att containrarna skapar sina datakataloger, och rätta sedan ägarskapet. En databas som redan innehåller data stoppas på källan innan filerna kopieras, eller flyttas med databasens eget dumpverktyg. Hoppa över `node_modules` vid uppladdningen och installera beroendena i `up()`.

## Felsökning

| Symptom | Åtgärd |
|---------|-----|
| Behörighet nekas efter uppladdningen | Kör `rdc repo admin ownership my-project` |
| En container slutade fungera efter att ägarskapet rättats | Stoppa med `rdc repo down`, ta bort den containerns datakatalog och kör `rdc repo up`. Containern återskapar den |
| En container startar inte | Läs `rdc repo logs my-project -c <container>` och kontrollera att tjänsten startades genom `renet compose` |

## Relaterat

- [Migrera compose-filer](/sv/docs/migration-compose)
- [Tjänster](/sv/docs/services)
- [Rediaccs regler](/sv/docs/rules-of-rediacc)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
