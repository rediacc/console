---
title: "Konfigurácia Hubu"
description: "Nakonfigurujte prostredia Hubu pomocou štítkov: trasy, šablóny kontajnerov, Docker pre každého používateľa, limity, hooky, kontrolné body a efemérny režim."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: sk
sourceHash: "9f048aa92252b14f"
---

# Konfigurácia Hubu

Celé správanie Hubu sa nastavuje štítkami na službe Hubu. Tajomstvá patria do `hub/.env`, nikdy nie do štítkov. Inštaláciu opisuje stránka [Hub](/sk/docs/hub).

## Trasy

`rediacc.hub.route.<prefix>=<port>` mapuje `<prefix>.<domain>` na port v kontajneri používateľa.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Každý prefix potrebuje aj router Traefik, ktorý smeruje na port Hubu.

## Šablóna kontajnera

| Štítok | Význam | Predvolená hodnota |
|---|---|---|
| `rediacc.hub.image` | Obraz kontajnera | prepínač `--container-image` |
| `rediacc.hub.command` | Spúšťací príkaz, kompatibilný s `bash -c` | žiadna |
| `rediacc.hub.user` | Používateľ v kontajneri, odporúča sa iný než root | `vscode` |
| `rediacc.hub.workspace` | Bod pripojenia pracovného priestoru | `/workspace` |
| `rediacc.hub.shm_size` | Zdieľaná pamäť v bajtoch | 1 GB |
| `rediacc.hub.docker` | `per-user` dá každému používateľovi vlastného démona Docker | žiadna |

Príkaz môže použiť `__SERVICE_IP__` (alebo `${SERVICE_IP}`) ako vlastnú adresu kontajnera. Tvar s `__` zabraňuje tomu, aby compose premennú rozvinul predčasne.

## Docker pre každého používateľa

S nastavením `rediacc.hub.docker=per-user` dostane každý používateľ vlastný `dockerd`, dostupný v jeho kontajneri ako `/var/run/docker.sock`. Používatelia spúšťajú `docker build` a `docker run` bez privilegovaných kontajnerov aj bez Docker-in-Docker a nevidia kontajnery ani obrazy iných používateľov. Dátový priečinok (data-root) pretrváva medzi reláciami, takže uložené obrazy prežijú aj kontrolné body pri nečinnosti.

## Limity

| Štítok | Príklad | Platí pre |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 jadrá) | Kontajner a démona používateľa |
| `rediacc.hub.limits.memory` | `8G` | Kontajner a démona používateľa |

## Viacero šablón

Používatelia si vyberajú šablónu pri prihlásení cez `https://code.example.com/_hub/login?template=python`. Ak pri neskoršom prihlásení šablónu zmeníte, kontajner sa zostaví nanovo. Šablóny sa definujú pomocou `rediacc.hub.templates.<name>.<field>`, pričom polia sú `image`, `command` a `user`. `rediacc.hub.template` určuje predvolenú šablónu.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Ploché štítky `rediacc.hub.image` a `rediacc.hub.command` definujú implicitnú predvolenú šablónu.

## Hooky životného cyklu

Hooky sa spúšťajú v kontajneri pod používateľom kontajnera.

| Štítok | Spúšťa sa |
|---|---|
| `rediacc.hub.hook.on_create` | Po prvom vytvorení kontajnera |
| `rediacc.hub.hook.checkpoint.pre_dump` | Pred kontrolným bodom, na zastavenie procesov, ktoré sa do neho nedajú uložiť (X server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Po obnovení, na ich opätovné spustenie |

## Kontrolné body a časový limit nečinnosti

Spustite Hub s prepínačom `--checkpoint` a s nenulovým `--idle-timeout`. Pre nečinné kontajnery sa potom vytvorí kontrolný bod a démon používateľa sa zastaví. Pri ďalšom prihlásení sa otvorené súbory, procesy a relácie terminálu obnovia za niekoľko sekúnd. Po troch neúspešných kontrolných bodoch za sebou u jedného používateľa Hub prejde na zastavenie a opätovné vytvorenie jeho kontajnera. `--idle-timeout=0` necháva kontajnery bežať neobmedzene.

## Efemérny režim

`rediacc.hub.mode=ephemeral` poskytne pri každom prihlásení čisté prostredie, napríklad na ukážky, školenia alebo CI. Pracovný priestor je v pamäti RAM a kontajner sa po zastavení odstráni. Predvolený režim `persistent` pracovný priestor zachováva.

## Súvisiace

- [Hub](/sk/docs/hub)
- [Hub OAuth](/sk/docs/hub-oauth)
- [Prevádzka Hubu](/sk/docs/hub-operations)
