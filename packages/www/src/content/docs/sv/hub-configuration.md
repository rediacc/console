---
title: "Konfiguration av Hub"
description: "Konfigurera Hub-miljöer med etiketter: rutter, containermallar, Docker per användare, gränser, hooks, tidsgräns för inaktivitet och efemärt läge."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: sv
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Konfiguration av Hub

Allt beteende i Hub ställs in med etiketter på Hub-tjänsten. Hemligheter hör hemma i `hub/.env`, aldrig i etiketter. Om installationen, se [Hub](/sv/docs/hub).

## Rutter

`rediacc.hub.route.<prefix>=<port>` kopplar `<prefix>.<domain>` till en port på användarens container.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Varje prefix behöver också en Traefik-router som pekar på Hub-porten.

## Containermall

| Etikett | Betydelse | Standard |
|---|---|---|
| `rediacc.hub.image` | Containeravbildning | Flaggan `--container-image` |
| `rediacc.hub.command` | Startkommando, kompatibelt med `bash -c` | inget |
| `rediacc.hub.user` | Användare i containern, helst inte root | `vscode` |
| `rediacc.hub.workspace` | Monteringspunkt för arbetsytan | `/workspace` |
| `rediacc.hub.shm_size` | Delat minne i byte | 1 GB |
| `rediacc.hub.docker` | `per-user` ger varje användare en egen Docker-daemon | ingen |

Kommandot kan använda `__SERVICE_IP__` (eller `${SERVICE_IP}`) för containerns egen adress. Formen med `__` undviker att compose expanderar variabeln för tidigt.

## Docker per användare

Med `rediacc.hub.docker=per-user` får varje användare en egen `dockerd`, tillgänglig som `/var/run/docker.sock` i sin container. Användarna kör `docker build` och `docker run` utan privilegierade containrar eller Docker-in-Docker, och kan inte se andra användares containrar eller avbildningar. Data-root finns kvar mellan sessionerna, så cachade avbildningar finns kvar även efter att tidsgränsen för inaktivitet har passerat.

## Gränser

| Etikett | Exempel | Gäller |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 kärnor) | Containern och användarens daemon |
| `rediacc.hub.limits.memory` | `8G` | Containern och användarens daemon |

## Flera mallar

Användarna väljer mall vid inloggningen med `https://code.example.com/_hub/login?template=python`. Om mallen byts vid en senare inloggning byggs containern om. Mallar definieras med `rediacc.hub.templates.<name>.<field>`, där fälten är `image`, `command` och `user`. `rediacc.hub.template` anger vilken som är standard.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

De platta etiketterna `rediacc.hub.image` och `rediacc.hub.command` definierar den underförstådda standardmallen.

## Livscykelhooks

Hooks körs i containern som containerns användare.

| Etikett | Körs |
|---|---|
| `rediacc.hub.hook.on_create` | Efter att en container har skapats, även efter att tidsgränsen för inaktivitet har passerat |
| `rediacc.hub.hook.checkpoint.pre_dump` | Anropas inte i den här versionen |
| `rediacc.hub.hook.checkpoint.post_restore` | Anropas inte i den här versionen |

## Tidsgräns för inaktivitet

När en container har varit inaktiv längre än `--idle-timeout` tar Hub bort den och stoppar användarens daemon. Arbetsytan och hemmappen finns kvar, utom i efemärt läge. Nästa besök skapar en ny container. Filerna i arbetsytan och i hemmappen finns där. Program som kördes, terminalsessioner och allt som har installerats på andra ställen i containern finns inte kvar. `--idle-timeout=0` håller containrarna igång utan tidsgräns.

`--checkpoint` och etiketten `rediacc.hub.checkpoint` har ingen effekt i den här versionen.

## Efemärt läge

`rediacc.hub.mode=ephemeral` ger en ren miljö med varje ny container, för demonstrationer, utbildning eller CI. Arbetsytan ligger i RAM, det finns ingen bestående hemmapp, och alla filer försvinner med containern. Standardläget, `persistent`, behåller arbetsytan och hemmappen.

## Relaterat

- [Hub](/sv/docs/hub)
- [OAuth för Hub](/sv/docs/hub-oauth)
- [Drift av Hub](/sv/docs/hub-operations)
