---
title: "Hub konfigurēšana"
description: "Konfigurējiet Hub vides ar etiķetēm: maršruti, konteineru veidnes, Docker katram lietotājam, ierobežojumi, āķi, dīkstāves noildze un īslaicīgais režīms."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: lv
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub konfigurēšana

Visu Hub darbību nosaka etiķetes, ko pievieno Hub pakalpojumam. Noslēpumi jāglabā failā `hub/.env`, nekad etiķetēs. Par instalēšanu skatiet [Hub](/lv/docs/hub).

## Maršruti

`rediacc.hub.route.<prefix>=<port>` sasaista `<prefix>.<domain>` ar portu lietotāja konteinerā.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Katram prefiksam vajag arī Traefik maršrutētāju, kas norāda uz Hub portu.

## Konteinera veidne

| Etiķete | Nozīme | Noklusējums |
|---|---|---|
| `rediacc.hub.image` | Konteinera attēls | karodziņš `--container-image` |
| `rediacc.hub.command` | Palaišanas komanda, saderīga ar `bash -c` | nav |
| `rediacc.hub.user` | Konteinera lietotājs, ieteicams ne-root | `vscode` |
| `rediacc.hub.workspace` | Darbvietas montēšanas punkts | `/workspace` |
| `rediacc.hub.shm_size` | Koplietojamā atmiņa baitos | 1 GB |
| `rediacc.hub.docker` | `per-user` dod katram lietotājam atsevišķu Docker dēmonu | nav |

Komandā konteinera paša adresei var izmantot `__SERVICE_IP__` (vai `${SERVICE_IP}`). Forma ar `__` novērš, ka compose to izvērš priekšlaikus.

## Docker katram lietotājam

Ar `rediacc.hub.docker=per-user` katrs lietotājs saņem atsevišķu `dockerd`, kas viņa konteinerā pieejams kā `/var/run/docker.sock`. Lietotāji izpilda `docker build` un `docker run` bez priviliģētiem konteineriem un bez Docker-in-Docker, un neredz citu lietotāju konteinerus vai attēlus. Datu saknes direktorijs saglabājas starp sesijām, tāpēc kešotie attēli ir uz vietas arī pēc dīkstāves noildzes.

## Ierobežojumi

| Etiķete | Piemērs | Attiecas uz |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 kodoli) | Konteineru un lietotāja dēmonu |
| `rediacc.hub.limits.memory` | `8G` | Konteineru un lietotāja dēmonu |

## Vairākas veidnes

Lietotāji veidni izvēlas pierakstoties ar `https://code.example.com/_hub/login?template=python`. Ja vēlākā pierakstīšanās reizē maina veidni, konteiners tiek izveidots no jauna. Veidnes definē ar `rediacc.hub.templates.<name>.<field>`, kur lauki ir `image`, `command` un `user`. `rediacc.hub.template` nosauc noklusējuma veidni.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Etiķetes bez veidnes nosaukuma, `rediacc.hub.image` un `rediacc.hub.command`, definē netiešo noklusējuma veidni.

## Dzīves cikla āķi

Āķi izpildās konteinerā ar konteinera lietotāju.

| Etiķete | Izpildās |
|---|---|
| `rediacc.hub.hook.on_create` | Pēc tam, kad konteiners izveidots, arī pēc dīkstāves noildzes |
| `rediacc.hub.hook.checkpoint.pre_dump` | Šajā versijā netiek izsaukts |
| `rediacc.hub.hook.checkpoint.post_restore` | Šajā versijā netiek izsaukts |

## Dīkstāves noildze

Kad konteiners ir dīkstāvē ilgāk par `--idle-timeout`, Hub to noņem un aptur lietotāja dēmonu. Darbvieta un mājas mape saglabājas, izņemot īslaicīgajā režīmā. Nākamajā apmeklējuma reizē izveido jaunu konteineru. Faili darbvietā un mājas mapē ir uz vietas. Darbojušos programmu, termināļa sesiju un visa, kas instalēts citur konteinerā, vairs nav. `--idle-timeout=0` atstāj konteinerus darboties bez laika ierobežojuma.

`--checkpoint` un etiķetei `rediacc.hub.checkpoint` šajā versijā nav ietekmes.

## Īslaicīgais režīms

`rediacc.hub.mode=ephemeral` ar katru jaunu konteineru dod tīru vidi demonstrācijām, apmācībām vai CI. Darbvieta atrodas RAM, paliekošas mājas mapes nav, un visi faili pazūd līdz ar konteineru. Noklusējums `persistent` saglabā darbvietu un mājas mapi.

## Saistītās lapas

- [Hub](/lv/docs/hub)
- [Hub OAuth](/lv/docs/hub-oauth)
- [Hub ekspluatācija](/lv/docs/hub-operations)
