---
title: "Serverreferens"
description: "Var repositoryfilerna finns, vilka bakgrundstjänster som håller repositoryn igång och vardagliga uppgifter på en Rediacc-server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: sv
sourceHash: "8a22892414c7dfef"
---

# Serverreferens

Den här sidan beskriver vad en Rediacc-server erbjuder när en uppgift kräver mer än de vardagliga `rdc`-kommandona: var repositoryfilerna finns, vad som håller repositoryn igång och hur du gör vanliga uppgifter. Det mesta arbetet görs från en arbetsstation med `rdc`. Den övergripande designen beskrivs i [Arkitektur](/sv/docs/architecture), och Rediaccs två delar i [CLI:t och serveragenten](/sv/docs/cli-and-server-agent).

## Katalogstruktur

Datalagret innehåller alla repositoryn på maskinen, som standard på `/mnt/rediacc`. Filerna i ett repository går bara att läsa medan det är monterat, och ett skal som öppnas med `rdc term connect my-app` startar inuti det. Varje tjänst har en egen katalog:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker-avbildningar, volymer och containerdata lagras också inne i repositoryt, så de krypteras tillsammans med det och följer med i säkerhetskopior och forkar.

## Systemd-tjänster

Rediacc-agenten körs som bakgrundstjänster på maskinen och kräver ingen tillsyn vid normal drift. De:

- Kör en isolerad Docker-daemon per monterat repository.
- Håller den omvända proxyns rutter synkroniserade med containrarna som körs.
- Monterar repositoryn med autostart vid uppstart och startar med några minuters mellanrum om alla repositoryn med autostart som har stannat.

`rdc machine status server-1` visar dem, och `rdc machine health server-1` rapporterar en tjänst som inte körs. Efter en uppgradering flyttar `rdc machine restart-services server-1` dem till den nya versionen. Se [Autostart](/sv/docs/services-autostart).

## Vanliga uppgifter

### Kör ett kommando i en container

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Återskapa tjänster efter en konfigurationsändring

Kör `rdc repo up` igen från arbetsstationen:

```bash
rdc repo up my-app
```

Ändrade containrar återskapas. Inne i ett repositoryskal gör `renet compose -- up -d`, kört från katalogen med `docker-compose.yml`, samma sak för en tjänst.

### Ta reda på vilken daemon som kör en container

```bash
rdc machine status server-1
```

Rapporten listar varje repository med dess containrar. `rdc repo status my-app` begränsar den till ett repository.

### Skapa och starta ett repository

1. Skapa det. Repositoryn krypteras som standard:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Lägg till `docker-compose.yml` och en `Rediaccfile` i repositoryt.
3. Starta det:

   ```bash
   rdc repo up my-app
   ```

## Tips

- Kör compose från katalogen där `docker-compose.yml` ligger.
- Ändra aldrig en tjänsts adressplats i `.rediacc.json` efter driftsättningen.
- Kör `rdc machine prune server-1 --dry-run` då och då för att hitta kvarlämnade resurser.
- Ta en ögonblicksbild som säkerhetskopia före riskfyllda ändringar (`rdc backup snapshot`).
- Förlorar du ett repositorys lösenord förlorar du dess data.

## Relaterat

- [Serverreferens: kommandon](/sv/docs/server-reference-commands)
- [Serverreferens: lagring](/sv/docs/server-reference-storage)
- [Nätverk](/sv/docs/networking)
- [Hub](/sv/docs/hub)
