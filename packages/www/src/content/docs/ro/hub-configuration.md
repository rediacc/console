---
title: "Configurarea Hub"
description: "Configurați mediile Hub cu etichete: rute, șabloane de containere, Docker pe utilizator, limite, hook-uri, puncte de control și modul efemer."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: ro
sourceHash: "9f048aa92252b14f"
---

# Configurarea Hub

Comportamentul Hub se stabilește în întregime prin etichete pe serviciul Hub. Secretele se pun în `hub/.env`, niciodată în etichete. Pentru instalare, consultați [Hub](/ro/docs/hub).

## Rute

`rediacc.hub.route.<prefix>=<port>` asociază `<prefix>.<domain>` cu un port din containerul utilizatorului.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Fiecare prefix are nevoie și de un router Traefik care să indice portul Hub.

## Șablonul de container

| Etichetă | Semnificație | Implicit |
|---|---|---|
| `rediacc.hub.image` | Imaginea containerului | Opțiunea `--container-image` |
| `rediacc.hub.command` | Comanda de pornire, compatibilă cu `bash -c` | niciuna |
| `rediacc.hub.user` | Utilizatorul din container, se recomandă unul diferit de root | `vscode` |
| `rediacc.hub.workspace` | Punctul de montare al spațiului de lucru | `/workspace` |
| `rediacc.hub.shm_size` | Memoria partajată, în octeți | 1 GB |
| `rediacc.hub.docker` | `per-user` îi dă fiecărui utilizator un daemon Docker dedicat | niciuna |

Comanda poate folosi `__SERVICE_IP__` (sau `${SERVICE_IP}`) pentru adresa containerului. Forma cu `__` evită expandarea prematură de către compose.

## Docker pe utilizator

Cu `rediacc.hub.docker=per-user`, fiecare utilizator primește un `dockerd` dedicat, disponibil ca `/var/run/docker.sock` în containerul lui. Utilizatorii rulează `docker build` și `docker run` fără containere privilegiate și fără Docker-in-Docker și nu pot vedea containerele sau imaginile altor utilizatori. Directorul data-root se păstrează între sesiuni, deci imaginile din cache rămân și după punctele de control făcute la inactivitate.

## Limite

| Etichetă | Exemplu | Se aplică la |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 nuclee) | Containerul și daemonul utilizatorului |
| `rediacc.hub.limits.memory` | `8G` | Containerul și daemonul utilizatorului |

## Mai multe șabloane

Utilizatorii aleg un șablon la conectare, cu `https://code.example.com/_hub/login?template=python`. Schimbarea șablonului la o conectare ulterioară reconstruiește containerul. Șabloanele se definesc cu `rediacc.hub.templates.<name>.<field>`, unde câmpurile sunt `image`, `command` și `user`. `rediacc.hub.template` indică șablonul implicit.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Etichetele simple `rediacc.hub.image` și `rediacc.hub.command` definesc șablonul implicit, fără nume.

## Hook-uri de ciclu de viață

Hook-urile rulează în container, ca utilizatorul containerului.

| Etichetă | Rulează |
|---|---|
| `rediacc.hub.hook.on_create` | După prima creare a containerului |
| `rediacc.hub.hook.checkpoint.pre_dump` | Înaintea unui punct de control, pentru a opri procesele care nu pot fi incluse în el (serverul X, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | După o restaurare, pentru a le reporni |

## Punct de control și expirare la inactivitate

Porniți Hub cu `--checkpoint` și cu o valoare `--idle-timeout` diferită de zero. Pentru containerele inactive se creează atunci un punct de control, iar daemonul utilizatorului se oprește. La următoarea conectare, fișierele deschise, procesele și sesiunile de terminal sunt restaurate în câteva secunde. După trei eșecuri consecutive ale punctului de control pentru un utilizator, Hub trece la oprirea și recrearea containerului acelui utilizator. `--idle-timeout=0` păstrează containerele pornite pe termen nelimitat.

## Modul efemer

`rediacc.hub.mode=ephemeral` oferă un mediu curat la fiecare conectare, pentru demonstrații, instruire sau CI. Spațiul de lucru este ținut în RAM, iar containerul este eliminat la oprire. Modul implicit, `persistent`, păstrează spațiul de lucru.

## Pagini conexe

- [Hub](/ro/docs/hub)
- [OAuth pentru Hub](/ro/docs/hub-oauth)
- [Operarea Hub](/ro/docs/hub-operations)
