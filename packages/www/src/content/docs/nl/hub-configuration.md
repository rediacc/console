---
title: "Hub configureren"
description: "Configureer Hub-omgevingen met labels: routes, containersjablonen, Docker per gebruiker, limieten, hooks, checkpoints en de tijdelijke modus."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: nl
sourceHash: "9f048aa92252b14f"
---

# Hub configureren

Al het gedrag van Hub stelt u in met labels op de Hub-dienst. Geheimen horen in `hub/.env`, nooit in labels. Zie [Hub](/nl/docs/hub) voor de installatie.

## Routes

`rediacc.hub.route.<prefix>=<port>` koppelt `<prefix>.<domain>` aan een poort in de container van de gebruiker.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Voor elk voorvoegsel is ook een Traefik-router nodig die naar de poort van Hub wijst.

## Containersjabloon

| Label | Betekenis | Standaard |
|---|---|---|
| `rediacc.hub.image` | Containerimage | optie `--container-image` |
| `rediacc.hub.command` | Startopdracht, compatibel met `bash -c` | geen |
| `rediacc.hub.user` | Gebruiker in de container, liefst niet root | `vscode` |
| `rediacc.hub.workspace` | Koppelpunt van de werkruimte | `/workspace` |
| `rediacc.hub.shm_size` | Gedeeld geheugen in bytes | 1 GB |
| `rediacc.hub.docker` | `per-user` geeft elke gebruiker een eigen Docker-daemon | geen |

De opdracht mag `__SERVICE_IP__` (of `${SERVICE_IP}`) gebruiken voor het eigen adres van de container. De `__`-vorm voorkomt dat compose de waarde te vroeg invult.

## Docker per gebruiker

Met `rediacc.hub.docker=per-user` krijgt elke gebruiker een eigen `dockerd`, beschikbaar als `/var/run/docker.sock` in zijn container. Gebruikers voeren `docker build` en `docker run` uit zonder geprivilegieerde containers of Docker-in-Docker, en kunnen de containers en images van andere gebruikers niet zien. De data-root blijft tussen sessies bestaan, zodat images in de cache bewaard blijven na een checkpoint bij inactiviteit.

## Limieten

| Label | Voorbeeld | Geldt voor |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 cores) | De container en de daemon van de gebruiker |
| `rediacc.hub.limits.memory` | `8G` | De container en de daemon van de gebruiker |

## Meerdere sjablonen

Gebruikers kiezen bij het inloggen een sjabloon met `https://code.example.com/_hub/login?template=python`. Kiest een gebruiker bij een latere login een ander sjabloon, dan wordt de container opnieuw opgebouwd. Sjablonen definieert u met `rediacc.hub.templates.<name>.<field>`, waarbij de velden `image`, `command` en `user` zijn. `rediacc.hub.template` noemt het standaardsjabloon.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

De platte labels `rediacc.hub.image` en `rediacc.hub.command` vormen het impliciete standaardsjabloon.

## Lifecycle-hooks

Hooks draaien in de container als de containergebruiker.

| Label | Wordt uitgevoerd |
|---|---|
| `rediacc.hub.hook.on_create` | Nadat de container voor het eerst is aangemaakt |
| `rediacc.hub.hook.checkpoint.pre_dump` | Vóór een checkpoint, om processen te stoppen die niet in een checkpoint kunnen (X-server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Na een herstel, om ze opnieuw te starten |

## Checkpoint en inactiviteitstime-out

Start Hub met `--checkpoint` en een `--idle-timeout` die niet nul is. Van inactieve containers wordt dan een checkpoint gemaakt en de daemon van de gebruiker stopt. Bij de volgende login zijn geopende bestanden, processen en terminalsessies binnen seconden hersteld. Na drie mislukte checkpoints achter elkaar voor een gebruiker valt Hub terug op het stoppen en opnieuw aanmaken van de container van die gebruiker. `--idle-timeout=0` houdt containers onbeperkt actief.

## Tijdelijke modus

`rediacc.hub.mode=ephemeral` geeft bij elke login een schone omgeving, voor demo's, training of CI. De werkruimte staat in het RAM en de container wordt bij het stoppen verwijderd. De standaard, `persistent`, bewaart de werkruimte.

## Gerelateerd

- [Hub](/nl/docs/hub)
- [Hub OAuth](/nl/docs/hub-oauth)
- [Beheer van de Hub](/nl/docs/hub-operations)
