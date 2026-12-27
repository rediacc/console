---
title: "Konfiguracija Hub"
description: "Nastavite okolja Hub z oznakami: poti, predloge vsebnikov, Docker za vsakega uporabnika, omejitve, kljuke, časovna omejitev nedejavnosti in efemerni način."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: sl
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Konfiguracija Hub

Celotno delovanje Hub nastavite z oznakami na storitvi Hub. Skrivnosti sodijo v `hub/.env`, nikoli v oznake. Za namestitev glejte [Hub](/sl/docs/hub).

## Poti

`rediacc.hub.route.<prefix>=<port>` preslika `<prefix>.<domain>` na vrata v uporabnikovem vsebniku.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Vsaka predpona potrebuje tudi usmerjevalnik Traefik, ki kaže na vrata Hub.

## Predloga vsebnika

| Oznaka | Pomen | Privzeto |
|---|---|---|
| `rediacc.hub.image` | Slika vsebnika | zastavica `--container-image` |
| `rediacc.hub.command` | Zagonski ukaz, združljiv z `bash -c` | brez |
| `rediacc.hub.user` | Uporabnik v vsebniku, priporočljivo ne root | `vscode` |
| `rediacc.hub.workspace` | Točka priklopa delovnega prostora | `/workspace` |
| `rediacc.hub.shm_size` | Deljeni pomnilnik v bajtih | 1 GB |
| `rediacc.hub.docker` | `per-user` vsakemu uporabniku da lasten demon Docker | brez |

Ukaz lahko uporabi `__SERVICE_IP__` (ali `${SERVICE_IP}`) za naslov samega vsebnika. Oblika z `__` prepreči, da bi compose spremenljivko razširil prezgodaj.

## Docker za vsakega uporabnika

Z `rediacc.hub.docker=per-user` dobi vsak uporabnik lasten `dockerd`, ki je v njegovem vsebniku na voljo kot `/var/run/docker.sock`. Uporabniki poganjajo `docker build` in `docker run` brez privilegiranih vsebnikov ali Docker-in-Docker in ne vidijo vsebnikov ali slik drugih uporabnikov. Podatkovna mapa (data-root) se ohrani med sejami, zato so predpomnjene slike še vedno tam tudi po izteku časa nedejavnosti.

## Omejitve

| Oznaka | Primer | Velja za |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 jedri) | Vsebnik in uporabnikov demon |
| `rediacc.hub.limits.memory` | `8G` | Vsebnik in uporabnikov demon |

## Več predlog

Uporabniki predlogo izberejo ob prijavi z `https://code.example.com/_hub/login?template=python`. Če predlogo spremenijo ob poznejši prijavi, se vsebnik znova zgradi. Predloge so določene z `rediacc.hub.templates.<name>.<field>`, kjer so polja `image`, `command` in `user`. `rediacc.hub.template` določa privzeto.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Oznaki brez imena predloge `rediacc.hub.image` in `rediacc.hub.command` določata implicitno privzeto predlogo.

## Kljuke življenjskega cikla

Kljuke se v vsebniku izvajajo kot uporabnik vsebnika.

| Oznaka | Kdaj se izvede |
|---|---|
| `rediacc.hub.hook.on_create` | Po izdelavi vsebnika, tudi po izteku časa nedejavnosti |
| `rediacc.hub.hook.checkpoint.pre_dump` | V tej različici se ne kliče |
| `rediacc.hub.hook.checkpoint.post_restore` | V tej različici se ne kliče |

## Časovna omejitev nedejavnosti

Ko je vsebnik nedejaven dlje od `--idle-timeout`, ga Hub odstrani in ustavi uporabnikov demon. Delovni prostor in domača mapa ostaneta, razen v efemernem načinu. Ob naslednjem obisku se ustvari nov vsebnik. Datoteke v delovnem prostoru in domači mapi so tam. Zagnanih programov, terminalskih sej in vsega, kar je bilo nameščeno drugje v vsebniku, pa ni več. `--idle-timeout=0` pusti vsebnike teči neomejeno.

`--checkpoint` in oznaka `rediacc.hub.checkpoint` v tej različici nimata učinka.

## Efemerni način

`rediacc.hub.mode=ephemeral` z vsakim novim vsebnikom da čisto okolje, za predstavitve, usposabljanje ali CI. Delovni prostor je v pomnilniku RAM, trajne domače mape ni, vse datoteke pa izginejo skupaj z vsebnikom. Privzeti način `persistent` ohrani delovni prostor in domačo mapo.

## Povezane strani

- [Hub](/sl/docs/hub)
- [Hub OAuth](/sl/docs/hub-oauth)
- [Upravljanje Hub](/sl/docs/hub-operations)
