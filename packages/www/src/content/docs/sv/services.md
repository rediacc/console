---
title: Tjänster
description: >-
  Driftsätt och hantera containeriserade tjänster med en Rediaccfile: start,
  stopp, åtgärder i grupp och de compose-regler som alla tjänster följer.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: sv
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Tjänster

Tjänster är de containrar som ett repository kör. En **Rediaccfile**, ett Bash-skript i repositoryt, anger hur de startas och stoppas, och `renet compose`, kommandot i Rediacc-agenten på maskinen, kör dem på repositoryts egen Docker-daemon.

## Rediaccfile

En Rediaccfile heter `Rediaccfile` eller `rediaccfile` och ligger i repositoryts rot eller i en underkatalog på första nivån. Dolda kataloger hoppas över. Filen läses in med source, så att dess funktioner delar samma skal och ser den exporterade miljön.

| Funktion | Körs när | Vid fel |
|---|---|---|
| `up()` | Repositoryt startar | Ett fel i roten stoppar allt. Ett fel i en underkatalog loggas och resten fortsätter |
| `down()` | Repositoryt stoppar | Så långt det går: varje Rediaccfile provas |
| `health()` | En hälsokontroll körs | Slutkod `0` ok, `1` varning, `2` fel, `75` håller fortfarande på att starta |
| `repair()` | `rdc repo repair` | Rättar det som dess egen `health()` rapporterade |

Alla funktioner är valfria. En minimal fil:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Använd `renet compose --` i stället för `docker compose`: kommandot tillämpar värdnätverk, tilldelar IP-adresser och lägger till de etiketter som proxyn behöver, och vanlig `docker compose` avvisas. Använd inte `sudo docker`: `sudo` tappar `DOCKER_HOST`, och Rediacc blockerar det.

### Ordning och struktur

`up` kör roten först och sedan underkatalogerna från A till Z. `down` kör underkatalogerna från Z till A och sedan roten. Oberoende grupper av tjänster får var sin underkatalog med en egen Rediaccfile och compose-fil.

### Miljö

| Variabel | Beskrivning |
|---|---|
| `REDIACC_WORKING_DIR` | Repositoryts monteringssökväg |
| `REDIACC_REPOSITORY` | Repositoryts GUID |
| `REDIACC_NETWORK_ID` | Identifierare för repositoryts isolerade miljö |
| `DOCKER_HOST` | Repositoryts egen Docker-daemon |
| `{SERVICE}_IP` | Adressen för varje tjänst, till exempel `POSTGRES_IP` |

Hälsa, reparation, tidsgränser och beteende vid avstängning beskrivs i [Livscykeln för Rediaccfile](/sv/docs/services-lifecycle).

## Starta och stoppa

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` monterar repositoryt vid behov, startar dess Docker-daemon, skapar tjänstekartan ur compose-filerna och kör `up()` i varje Rediaccfile. I utdata listas sedan proxyrutterna för varje tjänst, och egna domäner visas som huvudadress.

| Flagga | Gäller | Beskrivning |
|---|---|---|
| `--no-start` | `up` | Montera och förbered utan att köra `up()` |
| `--no-wait` | `up` | Avsluta kommandot så snart containrarna startar. Hälsokontrollerna blir klara i bakgrunden |
| `--unmount` | `down` | Stoppa även Docker-daemonen och avmontera repositoryt |
| `--skip-router-restart` | båda | Uppdatera inte proxyrutterna |

Efter `up()` testas varje HTTP-tjänst tills den tar emot anslutningar, så att den första förfrågan inte möts av ett 502-fel från proxyn. Testet ger upp efter 15 sekunder, och `--no-wait` hoppar över det.

## Åtgärder i grupp

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` stoppar även forkarna. `up --all` startar forkar bara med `--include-forks`, och namnger varje fork som utelämnas tillsammans med kommandot som startar den.

| Flagga | Beskrivning |
|---|---|
| `--include-forks` | Endast `up`: starta även forkarna |
| `--dry-run` | Visa vad som skulle hända |
| `--parallel` | Endast `up`: kör åtgärderna parallellt |
| `--concurrency <n>` | Endast `up`: högsta antal samtidiga åtgärder (standard 3) |

## Hemligheter i compose

Håll riktiga inloggningsuppgifter borta från compose-filer och `.env`-filer i repositoryt, eftersom forkar ärver dem. [Hemligheter för repositoryn](/sv/docs/repositories-secrets) injiceras vid driftsättningen och kopieras inte till forkar.

## Relaterat

- [Livscykeln för Rediaccfile](/sv/docs/services-lifecycle): hälsa, reparation, tidsgränser
- [Behörigheter och capabilities](/sv/docs/services-privileges)
- [Tjänsternas nätverk](/sv/docs/services-networking)
- [Autostart vid uppstart](/sv/docs/services-autostart)
- [Nätverk](/sv/docs/networking) och [CLI:t och serveragenten](/sv/docs/cli-and-server-agent)
