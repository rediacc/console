---
title: "Konfigurace Hubu"
description: "Nastavte prostředí Hubu pomocí štítků: trasy, šablony kontejnerů, Docker pro každého uživatele, limity, hooky, limit nečinnosti a dočasný režim."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: cs
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Konfigurace Hubu

Veškeré chování Hubu se nastavuje štítky na službě Hubu. Tajné údaje patří do `hub/.env`, nikdy do štítků. Instalaci popisuje [Hub](/cs/docs/hub).

## Trasy

`rediacc.hub.route.<prefix>=<port>` mapuje `<prefix>.<domain>` na port v kontejneru uživatele.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Každý prefix potřebuje také router Traefiku, který míří na port Hubu.

## Šablona kontejneru

| Štítek | Význam | Výchozí hodnota |
|---|---|---|
| `rediacc.hub.image` | Obraz kontejneru | Příznak `--container-image` |
| `rediacc.hub.command` | Spouštěcí příkaz kompatibilní s `bash -c` | žádná |
| `rediacc.hub.user` | Uživatel v kontejneru, doporučen jiný než root | `vscode` |
| `rediacc.hub.workspace` | Přípojný bod pracovního prostoru | `/workspace` |
| `rediacc.hub.shm_size` | Sdílená paměť v bajtech | 1 GB |
| `rediacc.hub.docker` | `per-user` dá každému uživateli vlastní démon Dockeru | žádná |

Příkaz může použít `__SERVICE_IP__` (nebo `${SERVICE_IP}`) pro vlastní adresu kontejneru. Tvar s `__` zabrání předčasnému rozvinutí nástrojem compose.

## Docker pro každého uživatele

S `rediacc.hub.docker=per-user` dostane každý uživatel vlastní `dockerd`, v kontejneru dostupný jako `/var/run/docker.sock`. Uživatelé spouštějí `docker build` a `docker run` bez privilegovaných kontejnerů a bez Dockeru v Dockeru a nevidí kontejnery ani obrazy ostatních uživatelů. Datový kořenový adresář přetrvává mezi relacemi, takže obrazy v mezipaměti tam zůstanou i po uplynutí limitu nečinnosti.

## Limity

| Štítek | Příklad | Platí pro |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 jádra) | Kontejner a démon uživatele |
| `rediacc.hub.limits.memory` | `8G` | Kontejner a démon uživatele |

## Více šablon

Uživatelé si šablonu vybírají při přihlášení adresou `https://code.example.com/_hub/login?template=python`. Změna šablony při pozdějším přihlášení kontejner znovu sestaví. Šablony se definují pomocí `rediacc.hub.templates.<name>.<field>`, kde pole jsou `image`, `command` a `user`. Výchozí šablonu určuje `rediacc.hub.template`.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Samostatné štítky `rediacc.hub.image` a `rediacc.hub.command` definují implicitní výchozí šablonu.

## Hooky životního cyklu

Hooky běží v kontejneru pod uživatelem kontejneru.

| Štítek | Spouští se |
|---|---|
| `rediacc.hub.hook.on_create` | Po vytvoření kontejneru, také po uplynutí limitu nečinnosti |
| `rediacc.hub.hook.checkpoint.pre_dump` | V této verzi se nevolá |
| `rediacc.hub.hook.checkpoint.post_restore` | V této verzi se nevolá |

## Časový limit nečinnosti

Když je kontejner nečinný déle než `--idle-timeout`, Hub ho odstraní a zastaví démona uživatele. Pracovní prostor a domovská složka zůstanou, s výjimkou dočasného režimu. Další návštěva vytvoří nový kontejner. Soubory v pracovním prostoru a v domovské složce tam jsou. Spuštěné programy, relace terminálu a vše, co bylo nainstalováno jinde v kontejneru, tam už nejsou. `--idle-timeout=0` nechá kontejnery běžet bez časového omezení.

`--checkpoint` a štítek `rediacc.hub.checkpoint` nemají v této verzi žádný účinek.

## Dočasný režim

`rediacc.hub.mode=ephemeral` poskytne s každým novým kontejnerem čisté prostředí, například pro ukázky, školení nebo CI. Pracovní prostor leží v paměti RAM, trvalá domovská složka neexistuje a všechny soubory zmizí spolu s kontejnerem. Výchozí režim `persistent` zachovává pracovní prostor a domovskou složku.

## Související

- [Hub](/cs/docs/hub)
- [OAuth v Hubu](/cs/docs/hub-oauth)
- [Provoz Hubu](/cs/docs/hub-operations)
