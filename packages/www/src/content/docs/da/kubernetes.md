---
title: "Kubernetes"
description: "Kør Kubernetes med den samme repository-model som Docker: et repository er et namespace, og en kørende klynge kan forkes eller flyttes med sine data."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: da
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes-klynger følger den samme model som Docker-repositories. En klynge er et navngivet sæt maskiner, et repository er et namespace i den, og forks kopierer data med det samme. En kørende klynge, inklusive dens data, kan forkes eller flyttes til en anden maskine på det samme Ceph-lager med en kort omskiftning. Workloads genstarter på destinationen, så der er en kort, målt omskiftning og ikke nul nedetid. Flytning til en klynge på et andet Ceph-lager er eksperimentel: kommandoen understøtter det, men det er ikke afprøvet fra ende til anden.

Klyngen kører [k3s](https://k3s.io/), som Rediacc installerer og administrerer.

## Begreber

| Begreb | Docker-repository | Kubernetes-repository |
|---|---|---|
| Kørselsmiljø | Isoleret Docker-daemon | Namespace i en klynge |
| Miljøvariabel | `DOCKER_HOST` | `KUBECONFIG` |
| Udrulles med | `renet compose` i Rediaccfilen | Filerne i `manifests/`, som `rdc repo up` anvender |
| Fork | Kopi af repositoryet | Kopi af namespacet og dets volumener |
| Kopi af hele klyngen | Ikke relevant | `rdc cluster fork`, `rdc cluster migrate` |

Klyngens noder er registreret som almindelige maskiner med navnet `<cluster>-<pool>-<n>`. Kommandoer til status og terminal virker uændret på dem. Sikkerhedskopiering til et lager dækker kun Docker-repositories: repositories i en klynge er ikke med.

## Opret et repository i en klynge

Repositoryets placering afgør dets kørselsmiljø. Der findes intet typeflag.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

De fleste repository-kommandoer accepterer et Kubernetes-repository og finder selv dets placering: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` og de andre. Sådan bruger du `kubectl` direkte:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Udrulning på en klynge

`rdc repo up` anvender alle filer i repositoryets mappe `manifests/` på dets namespace og kører derefter `up()` i Rediaccfilen. Undermapper læses ikke. Rediaccfilen behøver ingen kommando til manifesterne:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` er sat i begge funktioner, men det er `DOCKER_HOST` ikke. En Rediaccfile, der indeholder `renet compose`, afvises på en klynge, så én Rediaccfile kan ikke betjene både en maskine og en klynge. Rediacc omdanner ikke en compose-fil til manifester.

## Fork et repository

```bash
rdc repo fork orders --tag joseph
```

Det opretter namespacet `orders-joseph` i den samme klynge, kopierer alle volumener og udruller workloads. Med et Cloudflare-token er forkens URL aktiv med det samme under det overordnede repositorys wildcard-certifikat. Forks kopierer altid data og tager få sekunder, uanset datamængden. Se [Netværk](/da/docs/networking) om URL'er.

## Fork eller flyt en hel klynge

Handlinger på hele klyngen omfatter klyngen med alle dens repositories:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopien er crash-konsistent, ligesom når strømmen afbrydes og kommer igen. Som standard beholder en klyngefork skrivninger i et midlertidigt overlay (`--writes local`). Angiv `--writes ceph` for en varig klon. Destinationen for en fork skal være en anden klynge, da to klynger ikke kan dele én vært.

## Relateret

- [Kubernetes-klynger](/da/docs/kubernetes-clusters): deklarér, klargør, skalér og tag snapshots
- [Kubernetes-platformen](/da/docs/kubernetes-platform): lagring, distribution, registry og URL'er
- [Netværk](/da/docs/networking)
- [Arkitektur](/da/docs/architecture)
