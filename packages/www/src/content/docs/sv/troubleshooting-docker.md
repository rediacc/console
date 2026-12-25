---
title: "Felsökning: Docker"
description: "Rätta containrar på fel Docker-daemon, containrar utan nätverk och en repositorydaemon som inte fungerar efter en uppgradering av Rediacc-agenten."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: sv
sourceHash: "baaa161ad9ff5978"
---

# Felsökning: Docker

Varje repository kör en egen Docker-daemon, isolerad från värden och från andra repositoryn. De flesta överraskningar med Docker beror på att kommandot går till fel daemon eller på den isoleringen.

## Docker-kommandon använder fel daemon

Varje repository har en egen Docker-daemon. Kör Docker-kommandon via repositoryts skal, som väljer rätt daemon:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Containrar som syns på värdens egen Docker kommer oftast från `sudo docker` i en Rediaccfile. `sudo` tappar miljön som väljer repositorydaemonen, och Rediacc blockerar anropet. Ta bort `sudo`: funktionerna i Rediaccfile körs redan med de rättigheter de behöver.

## Inget nätverk i `docker run`

En container som startas med vanlig `docker run` i ett repositoryskal har inget routbart nätverk, så `apt update`, `pip install` och `curl` misslyckas vid DNS-uppslagningen. Det är avsiktligt: repositoryn är isolerade från varandra, och tjänster som startas med `renet compose` får egna adresser. Lägg till `--network host` för en engångscontainer:

```bash
docker run --rm --network host -it ubuntu bash
```

Använd en Rediaccfile för tjänster i produktion ([Tjänster](/sv/docs/services)).

## Daemonen fungerar inte efter en uppgradering av Rediacc-agenten

Repositoryts Docker-konfiguration byggs om vid varje start, så ingen migrering behövs. Starta om repositorydaemonerna så att de använder den installerade versionen, ett repository i taget. Detta startar om containrarna i varje repository:

```bash
rdc machine restart-services server-1 --include-docker
```

Om ett repository fortfarande inte fungerar stoppar och startar du det och läser sedan maskinens fynd:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Relaterat

- [Felsökning](/sv/docs/troubleshooting)
- [Tjänster](/sv/docs/services)
