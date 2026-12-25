---
title: "Hub konfigurēšana"
description: "Konfigurējiet Hub vides ar etiķetēm: maršruti, konteineru veidnes, Docker katram lietotājam, ierobežojumi, āķi, kontrolpunkti un īslaicīgais režīms."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: lv
sourceHash: "9f048aa92252b14f"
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

Ar `rediacc.hub.docker=per-user` katrs lietotājs saņem atsevišķu `dockerd`, kas viņa konteinerā pieejams kā `/var/run/docker.sock`. Lietotāji izpilda `docker build` un `docker run` bez priviliģētiem konteineriem un bez Docker-in-Docker, un neredz citu lietotāju konteinerus vai attēlus. Datu saknes direktorijs saglabājas starp sesijām, tāpēc kešotie attēli saglabājas arī pēc dīkstāves kontrolpunkta.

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
| `rediacc.hub.hook.on_create` | Pēc tam, kad konteiners pirmo reizi izveidots |
| `rediacc.hub.hook.checkpoint.pre_dump` | Pirms kontrolpunkta, lai apturētu procesus, kurus nevar iekļaut kontrolpunktā (X serveris, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Pēc atjaunošanas, lai tos restartētu |

## Kontrolpunkts un dīkstāves noildze

Palaidiet Hub ar `--checkpoint` un `--idle-timeout`, kas nav nulle. Tad dīkstāvē esošiem konteineriem izveido kontrolpunktu, un lietotāja dēmons apstājas. Nākamā pierakstīšanās dažās sekundēs atjauno atvērtos failus, procesus un termināļa sesijas. Ja lietotājam trīs reizes pēc kārtas neizdodas kontrolpunkts, Hub pāriet uz šī lietotāja konteinera apturēšanu un izveidošanu no jauna. `--idle-timeout=0` atstāj konteinerus darboties bez laika ierobežojuma.

## Īslaicīgais režīms

`rediacc.hub.mode=ephemeral` katrā pierakstīšanās reizē dod tīru vidi demonstrācijām, apmācībām vai CI. Darbvieta atrodas RAM, un, apturot konteineru, to noņem. Noklusējums `persistent` darbvietu saglabā.

## Saistītās lapas

- [Hub](/lv/docs/hub)
- [Hub OAuth](/lv/docs/hub-oauth)
- [Hub ekspluatācija](/lv/docs/hub-operations)
