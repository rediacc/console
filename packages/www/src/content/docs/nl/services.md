---
title: Diensten
description: >-
  Containerdiensten deployen en beheren met een Rediaccfile: starten, stoppen,
  bulkbewerkingen en de compose-regels die elke dienst volgt.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: nl
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Diensten

Diensten zijn de containers die een repository draait. Een **Rediaccfile**, een Bash-script in de repository, bepaalt hoe ze starten en stoppen, en `renet compose`, de opdracht van de Rediacc-agent op de machine, voert ze uit op de eigen Docker-daemon van de repository.

## De Rediaccfile

Een Rediaccfile heet `Rediaccfile` of `rediaccfile` en staat in de hoofdmap van de repository of in een submap op het eerste niveau. Verborgen mappen worden overgeslagen. Het bestand wordt met source ingeladen, dus de functies delen één shell en zien de geëxporteerde omgeving.

| Functie | Draait wanneer | Bij een fout |
|---|---|---|
| `up()` | De repository start | Een fout in de hoofdmap stopt alles. Een fout in een submap wordt gelogd en de rest gaat door |
| `down()` | De repository stopt | Naar beste vermogen: elke Rediaccfile wordt geprobeerd |
| `health()` | Er een gezondheidscontrole draait | Exit `0` in orde, `1` waarschuwing, `2` fout, `75` nog aan het opwarmen |
| `repair()` | `rdc repo repair` | Herstelt wat de eigen `health()` heeft gemeld |

Elke functie is optioneel. Een minimaal bestand:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Gebruik `renet compose --` in plaats van `docker compose`: dat past het hostnetwerk toe, wijst IP-adressen toe en voegt de labels toe die de proxy nodig heeft, en een gewone `docker compose` wordt geweigerd. Gebruik geen `sudo docker`: `sudo` geeft `DOCKER_HOST` niet door, en Rediacc blokkeert het.

### Volgorde en indeling

`up` draait eerst de hoofdmap en dan de submappen van A tot Z. `down` draait de submappen van Z tot A en dan de hoofdmap. Onafhankelijke groepen diensten krijgen elk een submap met een eigen Rediaccfile en compose-bestand.

### Omgeving

| Variabele | Beschrijving |
|---|---|
| `REDIACC_WORKING_DIR` | Koppelpad van de repository |
| `REDIACC_REPOSITORY` | GUID van de repository |
| `REDIACC_NETWORK_ID` | Identificatie van de geïsoleerde omgeving van de repository |
| `DOCKER_HOST` | De eigen Docker-daemon van de repository |
| `{SERVICE}_IP` | Adres van elke dienst, zoals `POSTGRES_IP` |

Gezondheid, reparatie, time-outs en het gedrag bij het afsluiten staan in [Levenscyclus van de Rediaccfile](/nl/docs/services-lifecycle).

## Starten en stoppen

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` koppelt de repository aan als dat nodig is, start haar Docker-daemon, genereert uit de compose-bestanden het overzicht van diensten en voert `up()` uit in elke Rediaccfile. De uitvoer somt daarna de proxyroutes van elke dienst op, en eigen domeinen staan als primaire URL.

| Optie | Geldt voor | Beschrijving |
|---|---|---|
| `--no-start` | `up` | Koppelen en voorbereiden zonder `up()` uit te voeren |
| `--no-wait` | `up` | Niet wachten: de opdracht is klaar zodra de containers starten. Gezondheidscontroles worden op de achtergrond afgemaakt |
| `--unmount` | `down` | Ook de Docker-daemon stoppen en de repository ontkoppelen |
| `--skip-router-restart` | beide | De proxyroutes niet vernieuwen |

Na `up()` wordt elke HTTP-dienst getest tot hij verbindingen aanneemt, zodat het eerste verzoek niet op een 502 van de proxy stuit. De test geeft het na 15 seconden op, en `--no-wait` slaat hem over.

## Bulkbewerkingen

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` stopt ook de forks. `up --all` start forks alleen met `--include-forks`, en noemt elke fork die het overslaat, met de opdracht die hem start.

| Optie | Beschrijving |
|---|---|
| `--include-forks` | Alleen `up`: ook de forks starten |
| `--dry-run` | Tonen wat er zou gebeuren |
| `--parallel` | Alleen `up`: bewerkingen parallel uitvoeren |
| `--concurrency <n>` | Alleen `up`: maximaal aantal gelijktijdige bewerkingen (standaard 3) |

## Geheimen in compose

Houd echte inloggegevens buiten compose-bestanden en `.env`-bestanden in de repository, want forks erven ze. [Repositorygeheimen](/nl/docs/repositories-secrets) worden bij het deployen geïnjecteerd en niet naar forks gekopieerd.

## Gerelateerd

- [Levenscyclus van de Rediaccfile](/nl/docs/services-lifecycle): gezondheid, reparatie, time-outs
- [Rechten en capabilities](/nl/docs/services-privileges)
- [Netwerk van diensten](/nl/docs/services-networking)
- [Autostart bij het opstarten](/nl/docs/services-autostart)
- [Netwerken](/nl/docs/networking) en [De CLI en de serveragent](/nl/docs/cli-and-server-agent)
