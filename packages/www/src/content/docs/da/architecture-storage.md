---
title: "Lagerplads og kryptering"
description: "Sådan krypteres repositories i hvile med en nøgle, der opbevares i kundens konfiguration, de to datastore-backends og Kubernetes-repositories"
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: da
sourceHash: "f5d9b49f65289ae0"
---

# Lagerplads og kryptering

På begge lagerbackends er hvert repository krypteret i hvile med sin egen nøgle, og nøglen opbevares i kundens konfiguration. Repositories ligger i en datastore pr. maskine. Denne side beskriver, hvad krypteringen beskytter, de to datastore-backends og Kubernetes-repositories. Det overordnede design er beskrevet i [Arkitektur](/da/docs/architecture).

Repositories gemmes i serverens datastore (som standard `/mnt/rediacc`). Hvert repository:

1. Har en tilfældigt genereret adgangssætning, som kaldes disknøglen.
2. Er krypteret som en helhed: programdata, Docker-images og volumener.
3. Er kun låst op, mens det er monteret, og kun med sin disknøgle.

Disknøglen gemmes i CLI-konfigurationen og **aldrig** på serveren, så mens appen er stoppet og låst, kan ingen læse dataene uden den, heller ikke med root på serveren eller en kopi af dens diske. Mens appen kører, kan en person med root på serveren gøre det. Når autostart er aktiveret, bliver en sekundær nøgle på serveren, så repositoryet monteres ved opstart. Se [Autostart](/da/docs/services-autostart).

## Lagerbackends

Backenden vælges én gang, når datastoren oprettes.

| Backend | Hvor dataene ligger | Forks |
|---|---|---|
| **Lokal** (standard) | En datastore på maskinens egen disk | Klar på få sekunder uanset størrelsen, ekstra diskplads kun efterhånden som forken ændres |
| **Ceph RBD** | Et image på en ekstern Ceph-klynge | Det samme, og en hel datastore kan forkes på én gang med `rdc datastore fork` |

Begge backends giver den samme repository-model, så `repo`-kommandoer, sikkerhedskopier og forks opfører sig ens. Med Ceph er lejerne isoleret fra hinanden inde i Ceph-klyngen. Hvert repository er krypteret med sin egen nøgle på begge backends. Ceph-volumenet under dem krypteres ikke en gang til. Se [Opsætning af maskiner](/da/docs/setup) for at initialisere de to backends og [Serverreference](/da/docs/server-reference) for datastore-kommandoerne.

## Kubernetes-repositories

En maskine kan også hoste **klynger**. Klyngen er beholderen, og et Kubernetes-repository er et namespace inde i den.

- En klynge, inklusive dens tilstand og data, forkes og migreres som én enhed.
- Et Kubernetes-repository er namespacet `<repo>` plus dets volumener. Hvert repositorys persistente volumener forkes uafhængigt af de andres.
- `KUBECONFIG` indsættes på samme måde, som `DOCKER_HOST` gør for Docker-repositories.

`rdc cluster fork` kloner en hel klynge, inklusive dens data, og `rdc cluster migrate` flytter den til en anden maskine på samme Ceph-lager med en kort omskiftning. Se [Kubernetes](/da/docs/kubernetes) for modellen, kommandoerne og de målte omskiftningstider.

## Relateret

- [Arkitektur](/da/docs/architecture)
- [Opsætning af maskiner](/da/docs/setup)
- [Kubernetes](/da/docs/kubernetes)
