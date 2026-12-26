---
title: "Serverreferens: kommandon"
description: "rdc-kommandona för repositoryn, compose, daemoner, proxy, status, kontrollpunkter och underhåll på en server, och de få kommandon som körs på själva servern."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: sv
sourceHash: "7cddf6671a5237c9"
---

# Serverreferens: kommandon

Varje serveruppgift har ett `rdc`-kommando som körs från arbetsstationen, hanterar inloggningsuppgifter och hittar maskinen. Några få kommandon körs på själva servern, i en Rediaccfile eller i ett root-skal som öppnats med `rdc term connect`. Kör valfritt kommando med `--help` för att se alla flaggor. Arbetsflöden finns i [Serverreferensen](/sv/docs/server-reference).

## Repositoryn

| Uppgift | Kommando |
|---|---|
| Lista | `rdc repo list -m server-1` |
| Detaljer | `rdc repo status my-app` |
| Skapa | `rdc repo create my-app -m server-1 --size 2G` |
| Starta (montera, sedan `up()`) | `rdc repo up my-app` |
| Stoppa (`down()`) | `rdc repo down my-app` |
| Forka (klar på några sekunder, oavsett storlek) | `rdc repo fork my-app --tag {tag}` |
| Utöka under drift | `rdc repo expand my-app --size 4G` |
| Ta bort med alla data | `rdc repo delete my-app` |

## Compose och Docker

I en Rediaccfile startar och stoppar `up()` och `down()` tjänster med `renet compose`, ett kommando i Rediacc-agenten på servern:

```bash
renet compose -- up -d
renet compose -- down
```

Från arbetsstationen läser du loggar och kör kommandon i en container med `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Kör compose från katalogen som innehåller `docker-compose.yml`.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemoner

Varje repository har en egen Docker-daemon som startas och stoppas tillsammans med repositoryt:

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

På servern visar `sudo renet proxy status`, `sudo renet proxy routes` och `sudo renet proxy health` proxyn, dess rutter och deras hälsa. Rutterna kommer från containrarnas etiketter. Se [Nätverk](/sv/docs/networking).

## Kontrollpunkter

En kontrollpunkt sparar tillståndet för containrar som körs, så att en fork eller återställning kan fortsätta där de var. Ta en när du forkar:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Forken återupptar de sparade processerna vid sin första `rdc repo up`. Minnesavbildningen läggs tillbaka bara om inget har körts på disken sedan den togs. Annars startar appen från sin disk, och rdc talar om det. Se [Regler för livemigrering](/sv/docs/rules-of-rediacc-criu).

## Säkerhetskopior

Använd `rdc backup snapshot` och `rdc repo push` eller `rdc repo pull`. De hanterar inloggningsuppgifter och hittar maskinen. Se [Säkerhetskopiering och återställning](/sv/docs/backup-restore).

## Underhåll

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandlåda för filsystemet

Skalsessioner som öppnas i ett repository, med `rdc term connect my-app` eller `rdc vscode connect my-app`, är begränsade till filerna i det repositoryt. Servern tillämpar begränsningen, och det finns inget att konfigurera.

## Hub

`renet hub` installerar och hanterar miljöer per användare på servern. Se [Hub](/sv/docs/hub).

## Relaterat

- [Serverreferens](/sv/docs/server-reference)
- [Serverreferens: lagring](/sv/docs/server-reference-storage)
- [CLI:t och serveragenten](/sv/docs/cli-and-server-agent)
