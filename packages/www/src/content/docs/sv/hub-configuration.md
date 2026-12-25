---
title: "Konfiguration av Hub"
description: "Konfigurera Hub-miljöer med etiketter: rutter, containermallar, Docker per användare, gränser, hooks, kontrollpunkter och efemärt läge."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: sv
sourceHash: "9f048aa92252b14f"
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

Med `rediacc.hub.docker=per-user` får varje användare en egen `dockerd`, tillgänglig som `/var/run/docker.sock` i sin container. Användarna kör `docker build` och `docker run` utan privilegierade containrar eller Docker-in-Docker, och kan inte se andra användares containrar eller avbildningar. Data-root finns kvar mellan sessionerna, så cachade avbildningar överlever kontrollpunkter vid inaktivitet.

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
| `rediacc.hub.hook.on_create` | Efter att containern har skapats första gången |
| `rediacc.hub.hook.checkpoint.pre_dump` | Före en kontrollpunkt, för att stoppa processer som inte kan tas med i en kontrollpunkt (X-server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Efter en återställning, för att starta om dem |

## Kontrollpunkter och tidsgräns för inaktivitet

Starta Hub med `--checkpoint` och en `--idle-timeout` som inte är noll. Då görs en kontrollpunkt av inaktiva containrar och användarens daemon stoppas. Nästa inloggning återställer öppna filer, processer och terminalsessioner på några sekunder. Efter tre misslyckade kontrollpunkter i rad för en användare går Hub över till att stoppa och återskapa användarens container. `--idle-timeout=0` håller containrarna igång utan tidsgräns.

## Efemärt läge

`rediacc.hub.mode=ephemeral` ger en ren miljö vid varje inloggning, för demonstrationer, utbildning eller CI. Arbetsytan ligger i RAM, och containern tas bort när den stoppas. Standardläget, `persistent`, behåller arbetsytan.

## Relaterat

- [Hub](/sv/docs/hub)
- [OAuth för Hub](/sv/docs/hub-oauth)
- [Drift av Hub](/sv/docs/hub-operations)
