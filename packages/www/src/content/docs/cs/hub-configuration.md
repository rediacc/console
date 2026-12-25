---
title: "Konfigurace Hubu"
description: "Nastavte prostředí Hubu pomocí štítků: trasy, šablony kontejnerů, Docker pro každého uživatele, limity, hooky, checkpointy a dočasný režim."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: cs
sourceHash: "9f048aa92252b14f"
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

S `rediacc.hub.docker=per-user` dostane každý uživatel vlastní `dockerd`, v kontejneru dostupný jako `/var/run/docker.sock`. Uživatelé spouštějí `docker build` a `docker run` bez privilegovaných kontejnerů a bez Dockeru v Dockeru a nevidí kontejnery ani obrazy ostatních uživatelů. Datový kořenový adresář přetrvává mezi relacemi, takže obrazy v mezipaměti přežijí i checkpointy po nečinnosti.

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
| `rediacc.hub.hook.on_create` | Po prvním vytvoření kontejneru |
| `rediacc.hub.hook.checkpoint.pre_dump` | Před checkpointem, k zastavení procesů, které checkpoint neumožňují (X server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Po obnovení, k jejich opětovnému spuštění |

## Checkpoint a časový limit nečinnosti

Spusťte Hub s `--checkpoint` a nenulovým `--idle-timeout`. U nečinných kontejnerů se pak vytvoří checkpoint a démon uživatele se zastaví. Při dalším přihlášení se během několika sekund obnoví otevřené soubory, procesy a relace terminálu. Po třech neúspěšných checkpointech za sebou u jednoho uživatele Hub přejde na zastavování a opětovné vytváření jeho kontejneru. `--idle-timeout=0` nechá kontejnery běžet bez časového omezení.

## Dočasný režim

`rediacc.hub.mode=ephemeral` poskytne při každém přihlášení čisté prostředí, například pro ukázky, školení nebo CI. Pracovní prostor leží v paměti RAM a kontejner se při zastavení odstraní. Výchozí režim `persistent` pracovní prostor zachovává.

## Související

- [Hub](/cs/docs/hub)
- [OAuth v Hubu](/cs/docs/hub-oauth)
- [Provoz Hubu](/cs/docs/hub-operations)
