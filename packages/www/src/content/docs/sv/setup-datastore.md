---
title: "Datalager"
description: "Ange storlek, utöka och välj backend för lagringspoolen som rymmer krypterade repositoryn."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: sv
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datalager

Ett datalager är lagringspoolen på en maskin som rymmer maskinens krypterade repositoryn. `rdc machine setup` skapar som standard ett lokalt datalager på serverns egen disk. Den backenden passar nästan alla driftsättningar med en enda maskin och kräver ingenting utöver servern.

## Ange datalagrets storlek

`--datastore-size` i `rdc machine setup` tar en procentandel av den tillgängliga disken (`95%`, standardvärdet) eller en absolut storlek som `50G` eller `1T`. Repositoryn får sin storlek separat vid `repo create` och kan växa medan de körs, så du behöver inte ta till i överkant.

Kontrollera ledigt utrymme på en maskin:

```bash
rdc machine status server-1 --system
```

## Utöka ett datalager

Ett extra lokalt datalager, ett som `rdc datastore list` skriver ut, ändrar du storlek på offline. Stoppa dess repositoryn, koppla bort det, ändra storleken och koppla till det igen:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Om en storleksändring avbryts kör du samma kommando igen. Det slutför det som återstod.

Ett datalager på Ceph kan bara växa, och det växer medan det är tillkopplat. Kör detta på maskinen som har det:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Datalagret som `rdc machine setup` skapar finns inte i den listan. Utöka det medan det används, på själva maskinen:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Repositoryvolymer i datalagret utökas separat med `rdc repo expand` (när repositoryt körs) eller `rdc repo resize` (när det är stoppat).

## Använd Ceph för delad lagring

För delad lagring eller lagring som skalas ut skapar du i stället datalagret på ett externt Ceph-kluster. Datalagret ligger då på en Ceph-blockavbildning (RBD), kan flyttas mellan maskiner, och forkar på det går lika snabbt som på ett lokalt datalager.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Alternativ | Beskrivning |
|--------|-------------|
| `--backend <type>` | `local` (på maskinens egen disk, stannar på maskinen) eller `rbd` (Ceph, kan flyttas mellan maskiner) |
| `--pool <name>` | Ceph-pool, `rbd` som standard |
| `--image <name>` | RBD-avbildningens namn, datalagrets namn som standard |
| `--cluster <name>` | Knyt datalagret till ett Kubernetes-kluster. Det rymmer då bara Kubernetes-repositoryn |

Konfigurationen sparar bara namnen på poolen och avbildningen. Cephs nyckelfiler stannar på maskinerna.

## Skapa ett repository på ett namngivet datalager

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Flytta eller avveckla ett datalager

| Uppgift | Kommando |
|------|---------|
| Visa tillstånd | `rdc datastore status <datastore>` |
| Koppla till en annan maskin | `rdc datastore attach <datastore> --to <machine>` |
| Ta över från en maskin som är borta | `rdc datastore attach <datastore> --to <machine> --force` |
| Koppla bort från maskinen | `rdc datastore detach <datastore>` |
| Forka ett datalager | `rdc datastore fork <datastore> --tag <tag>` |
| Ta bort | `rdc datastore delete <datastore>` |

Ett datalager på Ceph tillhör en maskin i taget. `--force` stänger ute den gamla maskinen, och när den kommer tillbaka låter den datalagret vara. Det kräver en aktuell version på varje maskin som använder datalagret: uppdatera var och en med `rdc machine setup <machine>` och starta om den en gång. En äldre version vet inte vems datalagret är och kan montera det en andra gång, vilket förstör data. Den använder också en enda Ceph-anslutning för alla sina datalager, så om den stängs ute från ett stannar även de andra.

När ingen maskin är antecknad som ägare kan en äldre version ha använt datalagret senast, och `--force` ensamt nekas. Lägg till `--old-machine-is-gone` bara när den maskinen förblir avstängd eller aldrig startar sin gamla version igen. En fork kan inte tas över från en maskin som är borta: gör en ny fork av dess original.

Ceph-nyckeln för varje maskin behöver rättigheterna `mon 'profile rbd'` och `osd 'profile rbd pool=<pool>'`. Med en snävare nyckel förblir ett datalager frånkopplat efter en omstart, och `--force` nekas.

## Relaterat

- [Konfigurera en maskin](/sv/docs/setup) för starten med tre kommandon
- [Arkitektur](/sv/docs/architecture) för en jämförelse mellan de två backenderna
- [Kubernetes](/sv/docs/kubernetes) för kluster och beständiga volymer
- [Repositoryn](/sv/docs/repositories) för att skapa repositoryn och ändra storlek på dem
