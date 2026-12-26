---
title: "Referința serverului: comenzi"
description: "Comenzile rdc pentru depozite, compose, daemoni, proxy, stare, puncte de control și întreținere pe un server, plus puținele comenzi rulate chiar pe server."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ro
sourceHash: "7cddf6671a5237c9"
---

# Referința serverului: comenzi

Fiecare sarcină pe server are o comandă `rdc` care rulează de pe stația de lucru, gestionează datele de autentificare și identifică sistemul. Câteva comenzi rulează chiar pe server, într-un Rediaccfile sau într-un shell de root deschis cu `rdc term connect`. Rulați orice comandă cu `--help` pentru toate opțiunile. Pentru fluxuri de lucru, consultați [Referința serverului](/ro/docs/server-reference).

## Depozite

| Sarcină | Comandă |
|---|---|
| Listare | `rdc repo list -m server-1` |
| Detalii | `rdc repo status my-app` |
| Creare | `rdc repo create my-app -m server-1 --size 2G` |
| Pornire (montare, apoi `up()`) | `rdc repo up my-app` |
| Oprire (`down()`) | `rdc repo down my-app` |
| Fork (gata în câteva secunde, indiferent de dimensiune) | `rdc repo fork my-app --tag {tag}` |
| Mărire în timpul funcționării | `rdc repo expand my-app --size 4G` |
| Ștergere cu toate datele | `rdc repo delete my-app` |

## Compose și Docker

Într-un Rediaccfile, `up()` și `down()` pornesc și opresc serviciile cu `renet compose`, o comandă a agentului Rediacc de pe server:

```bash
renet compose -- up -d
renet compose -- down
```

De pe stația de lucru, citiți jurnalele și rulați comenzi într-un container cu `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Rulați compose din directorul care conține `docker-compose.yml`.

## Stare

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemoni

Fiecare depozit are propriul daemon Docker, pornit și oprit odată cu depozitul:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Pe server, `sudo renet proxy status`, `sudo renet proxy routes` și `sudo renet proxy health` arată informații despre proxy, rutele lui și starea lor. Rutele provin din etichetele containerelor. Consultați [Rețea](/ro/docs/networking).

## Puncte de control

Un punct de control salvează starea containerelor pornite, astfel încât un fork sau o restaurare să le poată relua de unde erau. Capturați unul în timp ce faceți forkul:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Forkul reia procesele salvate la primul său `rdc repo up`. Imaginea de memorie este restaurată numai dacă pe disc nu a mai rulat nimic de când a fost creată. Altfel, aplicația pornește de pe discul ei, iar rdc anunță acest lucru. Consultați [Reguli pentru migrarea live](/ro/docs/rules-of-rediacc-criu).

## Backupuri

Folosiți `rdc backup snapshot` și `rdc repo push` sau `rdc repo pull`. Ele gestionează datele de autentificare și identificarea sistemului. Consultați [Backup și restaurare](/ro/docs/backup-restore).

## Întreținere

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox pentru sistemul de fișiere

Sesiunile shell deschise într-un depozit, cu `rdc term connect my-app` sau `rdc vscode connect my-app`, sunt limitate la fișierele acelui depozit. Limitarea este aplicată de server și nu trebuie configurat nimic.

## Hub

`renet hub` instalează și gestionează pe server medii pentru fiecare utilizator. Consultați [Hub](/ro/docs/hub).

## Pagini conexe

- [Referința serverului](/ro/docs/server-reference)
- [Referința serverului: stocare](/ro/docs/server-reference-storage)
- [CLI și agentul de pe server](/ro/docs/cli-and-server-agent)
