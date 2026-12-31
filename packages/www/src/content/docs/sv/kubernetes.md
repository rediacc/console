---
title: "Kubernetes"
description: "Kör Kubernetes med samma repositorymodell som Docker: ett repository är en namnrymd, och ett kluster som körs kan forkas eller flyttas med sina data."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: sv
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes-kluster följer samma modell som Docker-repositoryn. Ett kluster är en namngiven uppsättning maskiner, ett repository är en namnrymd i det, och forkar kopierar data omedelbart. Ett kluster som körs, inklusive dess data, kan forkas eller flyttas till en annan maskin på samma Ceph-lagring med en kort omkoppling. Arbetslasterna startar om på målet, så det är en uppmätt omkoppling, inte en flytt helt utan driftstopp. Att flytta till ett kluster på en annan Ceph-lagring är experimentellt: kommandot stöder det, men det har inte verifierats hela vägen.

Klustret kör [k3s](https://k3s.io/), som installeras och hanteras av Rediacc.

## Begrepp

| Begrepp | Docker-repository | Kubernetes-repository |
|---|---|---|
| Körmiljö | Isolerad Docker-daemon | Namnrymd i ett kluster |
| Miljövariabel | `DOCKER_HOST` | `KUBECONFIG` |
| Driftsätts med | `renet compose` i Rediaccfile | Filerna i `manifests/`, som tillämpas av `rdc repo up` |
| Fork | Kopia av repositoryt | Kopia av namnrymden och dess volymer |
| Kopia av hela klustret | Inte tillämpligt | `rdc cluster fork`, `rdc cluster migrate` |

Klustrets noder registreras som vanliga maskiner med namnet `<cluster>-<pool>-<n>`. Kommandona för status och terminal fungerar oförändrade på dem. Säkerhetskopiering till ett lager omfattar bara Docker-repositoryn: repositoryn i ett kluster ingår inte.

## Skapa ett repository i ett kluster

Platsen där repositoryt ligger avgör dess körmiljö. Det finns ingen typflagga.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

De flesta repositorykommandon godtar ett Kubernetes-repository och reder själva ut var det ligger: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` och de andra. Så här använder du `kubectl` direkt:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Driftsätt i ett kluster

`rdc repo up` tillämpar varje fil i repositoryts mapp `manifests/` på dess namnrymd och kör sedan `up()` i Rediaccfile. Undermappar läses inte. Rediaccfile behöver inget kommando för manifesten:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` är satt i båda funktionerna, och `DOCKER_HOST` är det inte. En Rediaccfile som innehåller `renet compose` avvisas i ett kluster, så en och samma Rediaccfile kan inte användas för både en maskin och ett kluster. Rediacc gör inte om en compose-fil till manifest.

## Forka ett repository

```bash
rdc repo fork orders --tag joseph
```

Detta skapar namnrymden `orders-joseph` i samma kluster, kopierar alla volymer och driftsätter arbetslasterna. Med en Cloudflare-token är forkens URL aktiv direkt under originalets wildcard-certifikat. Forkar kopierar alltid data och tar några sekunder, oavsett datamängden. Se [Nätverk](/sv/docs/networking) om URL:er.

## Forka eller flytta ett helt kluster

Åtgärder för hela kluster gäller hela klustret med alla dess repositoryn:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopian är kraschkonsistent, på samma sätt som efter ett strömavbrott. Som standard behåller en klusterfork skrivningar i ett tillfälligt överlägg (`--writes local`). Ange `--writes ceph` för en beständig klon. Målet för en fork måste vara ett annat kluster, eftersom två kluster inte kan dela en värdmaskin.

## Relaterat

- [Kubernetes-kluster](/sv/docs/kubernetes-clusters): deklarera, provisionera, skala och ta ögonblicksbilder
- [Kubernetes-plattformen](/sv/docs/kubernetes-platform): lagring, distribution, register och URL:er
- [Nätverk](/sv/docs/networking)
- [Arkitektur](/sv/docs/architecture)
