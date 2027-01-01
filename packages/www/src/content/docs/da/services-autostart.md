---
title: "Autostart ved opstart"
description: "Montér repositories, og start deres tjenester automatisk, når en maskine starter."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: da
sourceHash: "9bc1fad33a3b86cb"
---

# Autostart ved opstart

Uden autostart skal repositories monteres og startes manuelt, efter at en maskine er genstartet. Med autostart slået til monterer maskinen repositoryet, starter dets Docker-daemon og kører `up()` ved opstart. Ved nedlukning kører den `down()`, stopper daemonerne og lukker de krypterede volumener.

Når autostart aktiveres, gemmes der en nøglefil til repositoryet på maskinens disk. Alle med root-adgang til maskinen kan derefter montere repositoryet uden disknøglen. Afvej det først i forhold til trusselsmodellen.

## Aktivér og deaktiver

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Disknøglen virker fortsat, mens autostart er slået til. Deaktivering fjerner den gemte nøgle.

## Efter en overførsel mellem maskiner

Efter `repo push`, `repo pull` eller en migrering passer nøglefilen på den nye maskine ikke længere. Når autostart er slået til, opdager `rdc repo up` det, genskaber nøglefilen og udskriver `Refreshing keyfile credential for <guid>`. Disknøglen ændres aldrig. Når autostart er slået fra, springes kontrollen over, og en fejl blokerer ikke udrulningen.

## Genopretning efter opstart

En periodisk afstemning genopretter repositories, der går ned efter opstarten. Se [Autostart og genopretning](/da/docs/autostart-recovery).

## Relateret

- [Tjenester](/da/docs/services)
- [Autostart og genopretning](/da/docs/autostart-recovery)
- [Repositories](/da/docs/repositories)
