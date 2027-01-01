---
title: "Problemen oplossen: Docker"
description: "Problemen oplossen met containers op de verkeerde Docker-daemon, containers zonder netwerk en een repositorydaemon die na een upgrade van de Rediacc-agent niet start."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: nl
sourceHash: "baaa161ad9ff5978"
---

# Problemen oplossen: Docker

Elke repository draait een eigen Docker-daemon, geïsoleerd van de host en van andere repository's. De meeste verrassingen met Docker komen doordat u met de verkeerde daemon praat, of door die isolatie.

## Docker-opdrachten gebruiken de verkeerde daemon

Elke repository heeft een eigen Docker-daemon. Voer Docker-opdrachten uit via de shell van de repository, die de juiste daemon kiest:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Containers die op de eigen Docker van de host verschijnen, komen meestal van `sudo docker` in een Rediaccfile. `sudo` geeft de omgeving die de daemon van de repository kiest, niet door, en Rediacc blokkeert de aanroep. Verwijder `sudo`: de functies van de Rediaccfile draaien al met de rechten die ze nodig hebben.

## Geen netwerk binnen `docker run`

Een container die met een gewone `docker run` in de shell van een repository is gestart, heeft geen routeerbaar netwerk, dus `apt update`, `pip install` en `curl` mislukken op DNS. Dat is bewust: repository's zijn van elkaar geïsoleerd, en diensten die met `renet compose` zijn gestart, krijgen een eigen adres. Voeg voor een eenmalige container `--network host` toe:

```bash
docker run --rm --network host -it ubuntu bash
```

Gebruik voor productiediensten een Rediaccfile ([Diensten](/nl/docs/services)).

## Daemon start niet na een upgrade van de Rediacc-agent

De Docker-configuratie van de repository wordt bij elke start opnieuw opgebouwd, dus er is geen migratie nodig. Herstart de daemons van de repository's met de geïnstalleerde versie, één repository tegelijk. Hierbij worden de containers van elke repository herstart:

```bash
rdc machine restart-services server-1 --include-docker
```

Als één repository blijft mislukken, stop en start die dan en lees daarna de bevindingen van de machine:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Gerelateerd

- [Problemen oplossen](/nl/docs/troubleshooting)
- [Diensten](/nl/docs/services)
