---
title: "Serverreference: kommandoer"
description: "Kommandoerne i rdc til repositories, compose, daemons, proxy, status, checkpoints og vedligeholdelse på en server og de få kommandoer, der køres på selve serveren."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: da
sourceHash: "7cddf6671a5237c9"
---

# Serverreference: kommandoer

Alle opgaver på serveren har en `rdc`-kommando, der køres fra arbejdsstationen, håndterer adgangsoplysninger og finder maskinen. Nogle få kommandoer køres på selve serveren, i en Rediaccfile eller i en root-shell, der er åbnet med `rdc term connect`. Kør en hvilken som helst kommando med `--help` for at se alle flag. Arbejdsgangene er beskrevet i [Serverreference](/da/docs/server-reference).

## Repositories

| Opgave | Kommando |
|---|---|
| Vis liste | `rdc repo list -m server-1` |
| Detaljer | `rdc repo status my-app` |
| Opret | `rdc repo create my-app -m server-1 --size 2G` |
| Start (montér, derefter `up()`) | `rdc repo up my-app` |
| Stop (`down()`) | `rdc repo down my-app` |
| Fork (klar på få sekunder uanset størrelsen) | `rdc repo fork my-app --tag {tag}` |
| Udvid under drift | `rdc repo expand my-app --size 4G` |
| Slet med alle data | `rdc repo delete my-app` |

## Compose og Docker

I en Rediaccfile starter og stopper `up()` og `down()` tjenesterne med `renet compose`, en kommando i Rediacc-agenten på serveren:

```bash
renet compose -- up -d
renet compose -- down
```

Fra arbejdsstationen læser du logs og kører kommandoer i en container med `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Kør compose fra den mappe, der indeholder `docker-compose.yml`.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemons

Hvert repository har sin egen Docker-daemon, der startes og stoppes sammen med repositoryet:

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

På serveren viser `sudo renet proxy status`, `sudo renet proxy routes` og `sudo renet proxy health` proxyen, dens ruter og deres tilstand. Ruterne kommer fra containernes labels. Se [Netværk](/da/docs/networking).

## Checkpoints

Et checkpoint gemmer tilstanden i kørende containere, så en fork eller en gendannelse kan genoptage dem, hvor de var. Tag et, når du laver en fork:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Forken genoptager de gemte processer ved sin første `rdc repo up`. Hukommelsesbilledet gendannes kun, når intet har kørt på disken, siden det blev taget. Ellers starter appen fra sin disk, og rdc giver besked. Se [Regler for live-migrering](/da/docs/rules-of-rediacc-criu).

## Sikkerhedskopier

Brug `rdc backup snapshot` og `rdc repo push` eller `rdc repo pull`. De håndterer adgangsoplysninger og finder maskinen. Se [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore).

## Vedligeholdelse

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox for filsystemet

Shellsessioner, der åbnes i et repository med `rdc term connect my-app` eller `rdc vscode connect my-app`, er begrænset til det repositorys filer. Begrænsningen håndhæves af serveren, og der er intet at konfigurere.

## Hub

`renet hub` installerer og administrerer miljøer pr. bruger på serveren. Se [Hub](/da/docs/hub).

## Relateret

- [Serverreference](/da/docs/server-reference)
- [Serverreference: lagerplads](/da/docs/server-reference-storage)
- [CLI'en og serveragenten](/da/docs/cli-and-server-agent)
