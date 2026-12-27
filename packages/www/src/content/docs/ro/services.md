---
title: Servicii
description: >-
  Implementați și administrați servicii în containere cu un Rediaccfile:
  pornire, oprire, operațiuni în masă și regulile compose pe care le respectă
  fiecare serviciu.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: ro
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Servicii

Serviciile sunt containerele pe care le rulează un depozit. Un **Rediaccfile**, un script Bash din depozit, stabilește cum pornesc și cum se opresc, iar `renet compose`, comanda agentului Rediacc de pe sistem, le rulează pe daemonul Docker propriu al depozitului.

## Rediaccfile

Un Rediaccfile se numește `Rediaccfile` sau `rediaccfile` și se află în rădăcina depozitului sau într-un subdirector de prim nivel. Directoarele ascunse sunt ignorate. Fișierul este încărcat cu source, așa că funcțiile lui folosesc același shell și văd mediul exportat.

| Funcție | Rulează când | La eșec |
|---|---|---|
| `up()` | Depozitul pornește | Un eșec în rădăcină oprește totul. Un eșec într-un subdirector este înregistrat, iar restul continuă |
| `down()` | Depozitul se oprește | Se încearcă tot ce se poate: se apelează fiecare Rediaccfile |
| `health()` | Rulează o verificare de stare | Cod de ieșire `0` în regulă, `1` avertisment, `2` eroare, `75` încă pornește |
| `repair()` | `rdc repo repair` | Repară ce a raportat propriul `health()` |

Fiecare funcție este opțională. Un fișier minimal:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Folosiți `renet compose --` în loc de `docker compose`: aplică rețeaua de tip host, atribuie IP-uri și adaugă etichetele de care are nevoie proxy-ul, iar `docker compose` simplu este respins. Nu folosiți `sudo docker`: `sudo` elimină `DOCKER_HOST`, iar Rediacc îl blochează.

### Ordine și structură

`up` rulează mai întâi rădăcina, apoi subdirectoarele de la A la Z. `down` rulează subdirectoarele de la Z la A, apoi rădăcina. Grupurile independente de servicii primesc fiecare un subdirector cu propriul Rediaccfile și fișier compose.

### Mediu

| Variabilă | Descriere |
|---|---|
| `REDIACC_WORKING_DIR` | Calea de montare a depozitului |
| `REDIACC_REPOSITORY` | GUID-ul depozitului |
| `REDIACC_NETWORK_ID` | Identificatorul mediului izolat al depozitului |
| `DOCKER_HOST` | Daemonul Docker propriu al depozitului |
| `{SERVICE}_IP` | Adresa fiecărui serviciu, de exemplu `POSTGRES_IP` |

Verificarea de stare, repararea, timpii de expirare și comportamentul la oprire sunt în [Ciclul de viață al Rediaccfile](/ro/docs/services-lifecycle).

## Pornire și oprire

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` montează depozitul dacă este nevoie, îi pornește daemonul Docker, generează harta serviciilor din fișierele compose și rulează `up()` în fiecare Rediaccfile. Ieșirea listează apoi rutele proxy pentru fiecare serviciu, iar domeniile personalizate apar ca URL principal. 

| Opțiune | Se aplică la | Descriere |
|---|---|---|
| `--no-start` | `up` | Montează și pregătește fără a rula `up()` |
| `--no-wait` | `up` | Revine imediat ce pornesc containerele. Verificările de stare se termină în fundal |
| `--unmount` | `down` | Oprește și daemonul Docker și demontează depozitul |
| `--skip-router-restart` | ambele | Nu reîmprospătează rutele proxy |

După `up()`, fiecare serviciu HTTP este testat până acceptă conexiuni, astfel încât prima cerere să nu primească un 502 de la proxy. Testul renunță după 15 secunde, iar `--no-wait` îl omite.

## Operațiuni în masă

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` oprește și forkurile. `up --all` pornește forkurile numai cu `--include-forks` și numește fiecare fork pe care îl lasă pe dinafară, împreună cu comanda care îl pornește.

| Opțiune | Descriere |
|---|---|
| `--include-forks` | Numai pentru `up`: pornește și forkurile |
| `--dry-run` | Arată ce s-ar întâmpla |
| `--parallel` | Numai pentru `up`: rulează operațiunile în paralel |
| `--concurrency <n>` | Numai pentru `up`: numărul maxim de operațiuni simultane (implicit 3) |

## Secrete în compose

Nu puneți date de autentificare reale în fișierele compose sau în fișierele `.env` din depozit, deoarece forkurile le moștenesc. [Secretele depozitului](/ro/docs/repositories-secrets) sunt injectate la implementare și nu sunt copiate în forkuri.

## Pagini conexe

- [Ciclul de viață al Rediaccfile](/ro/docs/services-lifecycle): verificare de stare, reparare, timpi de expirare
- [Privilegii și capabilități](/ro/docs/services-privileges)
- [Rețeaua serviciilor](/ro/docs/services-networking)
- [Pornire automată la boot](/ro/docs/services-autostart)
- [Rețea](/ro/docs/networking) și [CLI și agentul de pe server](/ro/docs/cli-and-server-agent)
