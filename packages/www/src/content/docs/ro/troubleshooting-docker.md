---
title: "Depanare: Docker"
description: "Remediați containerele de pe daemonul Docker greșit, containerele fără rețea și un daemon de depozit care eșuează după o actualizare a agentului Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: ro
sourceHash: "baaa161ad9ff5978"
---

# Depanare: Docker

Fiecare depozit rulează propriul daemon Docker, izolat de gazdă și de celelalte depozite. Majoritatea surprizelor legate de Docker apar când comunicați cu daemonul greșit sau din cauza acestei izolări.

## Comenzile Docker folosesc daemonul greșit

Fiecare depozit are propriul daemon Docker. Rulați comenzile Docker prin shell-ul depozitului, care selectează daemonul corect:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Containerele care apar pe Docker-ul propriu al gazdei provin de obicei dintr-un `sudo docker` într-un Rediaccfile. `sudo` elimină mediul care selectează daemonul depozitului, iar Rediacc blochează apelul. Eliminați `sudo`: funcțiile din Rediaccfile rulează deja cu privilegiile de care au nevoie.

## Fără rețea în `docker run`

Un container pornit cu un `docker run` simplu într-un shell de depozit nu are o rețea rutabilă, așa că `apt update`, `pip install` și `curl` eșuează la DNS. Acest lucru este intenționat: depozitele sunt izolate unele de altele, iar serviciile pornite cu `renet compose` primesc propriile adrese. Pentru un container de unică folosință, adăugați `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Pentru serviciile de producție, folosiți un Rediaccfile ([Servicii](/ro/docs/services)).

## Daemonul eșuează după o actualizare a agentului Rediacc

Configurația Docker a depozitului este reconstruită la fiecare pornire, deci nu este necesară nicio migrare. Reporniți daemonii depozitelor pe versiunea instalată, câte un depozit pe rând. Comanda repornește containerele fiecărui depozit:

```bash
rdc machine restart-services server-1 --include-docker
```

Dacă un depozit eșuează în continuare, opriți-l și porniți-l, apoi citiți constatările despre sistem:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Pagini conexe

- [Depanare](/ro/docs/troubleshooting)
- [Servicii](/ro/docs/services)
