---
title: "Serverreferentie: opdrachten"
description: "De rdc-opdrachten voor repository's, compose, daemons, proxy, status, checkpoints en onderhoud op een server, en de paar opdrachten die op de server zelf draaien."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: nl
sourceHash: "7cddf6671a5237c9"
---

# Serverreferentie: opdrachten

Voor elke servertaak is er een `rdc`-opdracht die vanaf het werkstation draait, de inloggegevens afhandelt en de machine opzoekt. Een paar opdrachten draaien op de server zelf, in een Rediaccfile of in een rootshell die u met `rdc term connect` opent. Voer een opdracht met `--help` uit om alle opties te zien. Zie [Serverreferentie](/nl/docs/server-reference) voor werkwijzen.

## Repository's

| Taak | Opdracht |
|---|---|
| Lijst | `rdc repo list -m server-1` |
| Details | `rdc repo status my-app` |
| Aanmaken | `rdc repo create my-app -m server-1 --size 2G` |
| Starten (aankoppelen, daarna `up()`) | `rdc repo up my-app` |
| Stoppen (`down()`) | `rdc repo down my-app` |
| Forken (binnen seconden klaar, ongeacht de grootte) | `rdc repo fork my-app --tag {tag}` |
| Vergroten terwijl hij draait | `rdc repo expand my-app --size 4G` |
| Verwijderen met alle gegevens | `rdc repo delete my-app` |

## Compose en Docker

In een Rediaccfile starten en stoppen `up()` en `down()` de diensten met `renet compose`, een opdracht van de Rediacc-agent op de server:

```bash
renet compose -- up -d
renet compose -- down
```

Lees vanaf het werkstation logs en voer opdrachten in een container uit met `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Voer compose uit vanuit de map die `docker-compose.yml` bevat.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemons

Elke repository heeft een eigen Docker-daemon, die met de repository start en stopt:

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

Op de server melden `sudo renet proxy status`, `sudo renet proxy routes` en `sudo renet proxy health` de proxy, de routes en hun gezondheid. Routes komen uit containerlabels. Zie [Netwerken](/nl/docs/networking).

## Checkpoints

Een checkpoint slaat de toestand van draaiende containers op, zodat een fork of herstel ze kan hervatten waar ze waren. Leg er een vast tijdens het forken:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

De fork hervat de opgeslagen processen bij de eerste `rdc repo up`. De geheugenimage wordt alleen teruggezet als er sinds het maken ervan niets op de schijf heeft gedraaid. Anders start de app vanaf zijn schijf, en rdc meldt dat. Zie [Regels voor live migratie](/nl/docs/rules-of-rediacc-criu).

## Back-ups

Gebruik `rdc backup snapshot` en `rdc repo push` of `rdc repo pull`. Ze beheren de inloggegevens en zoeken de machine op. Zie [Back-up en herstel](/nl/docs/backup-restore).

## Onderhoud

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Bestandssysteemsandbox

Shellsessies die in een repository zijn geopend, met `rdc term connect my-app` of `rdc vscode connect my-app`, zijn beperkt tot de bestanden van die repository. De server past de beperking toe, u hoeft niets te configureren.

## Hub

`renet hub` installeert en beheert op de server omgevingen per gebruiker. Zie [Hub](/nl/docs/hub).

## Gerelateerd

- [Serverreferentie](/nl/docs/server-reference)
- [Serverreferentie: opslag](/nl/docs/server-reference-storage)
- [De CLI en de serveragent](/nl/docs/cli-and-server-agent)
