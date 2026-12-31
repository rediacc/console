---
title: "Kubernetes"
description: "Gebruik Kubernetes met hetzelfde repositorymodel als Docker: een repository is een namespace, en een draaiend cluster kan met zijn gegevens worden geforkt of verplaatst."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: nl
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes-clusters volgen hetzelfde model als Docker-repository's. Een cluster is een benoemde set machines, een repository is een namespace daarbinnen, en forks kopiëren gegevens direct. Een draaiend cluster, inclusief zijn gegevens, kan worden geforkt, of met een korte omschakeling worden verplaatst naar een andere machine op dezelfde Ceph-opslag. De workloads starten opnieuw op de bestemming, dus dit is een omschakeling met gemeten duur en niet zonder downtime. Verplaatsen naar een cluster op een andere Ceph-opslag is experimenteel: de opdracht ondersteunt het, maar het is niet van begin tot eind bewezen.

Het cluster draait [k3s](https://k3s.io/), geïnstalleerd en beheerd door Rediacc.

## Begrippen

| Begrip | Docker-repository | Kubernetes-repository |
|---|---|---|
| Waar de runtime draait | Geïsoleerde Docker-daemon | Namespace in een cluster |
| Omgevingsvariabele | `DOCKER_HOST` | `KUBECONFIG` |
| Gedeployd door | `renet compose` in de Rediaccfile | De bestanden in `manifests/`, toegepast door `rdc repo up` |
| Fork | Kopie van de repository | Kopie van de namespace en zijn volumes |
| Kopie van de hele omgeving | Niet van toepassing | `rdc cluster fork`, `rdc cluster migrate` |

Clusternodes worden geregistreerd als gewone machines met de naam `<cluster>-<pool>-<n>`. Status- en terminalopdrachten werken er ongewijzigd op. Back-ups naar een opslag omvatten alleen Docker-repository's: repository's in een cluster zijn niet inbegrepen.

## Een repository in een cluster aanmaken

De plaats van de repository bepaalt de runtime. Er is geen optie voor het type.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

De meeste repositoryopdrachten accepteren een Kubernetes-repository en bepalen de plaatsing zelf: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` en de andere. Zo gebruikt u `kubectl` rechtstreeks:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Deployen op een cluster

`rdc repo up` past elk bestand in de map `manifests/` van de repository toe op de namespace ervan en voert daarna `up()` van de Rediaccfile uit. Submappen worden niet gelezen. De Rediaccfile heeft geen opdracht voor de manifesten nodig:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` is in beide functies ingesteld en `DOCKER_HOST` niet. Een Rediaccfile die `renet compose` bevat, wordt op een cluster geweigerd, dus één Rediaccfile kan niet zowel een machine als een cluster bedienen. Rediacc zet een compose-bestand niet om in manifesten.

## Een repository forken

```bash
rdc repo fork orders --tag joseph
```

Dit maakt de namespace `orders-joseph` aan in hetzelfde cluster, kopieert alle volumes en deployt de workloads. Met een Cloudflare-token is de URL van de fork direct bereikbaar onder het wildcardcertificaat van de bovenliggende repository. Forks kopiëren altijd de gegevens en duren enkele seconden, hoe groot de gegevens ook zijn. Zie [Netwerken](/nl/docs/networking) voor URL's.

## Een heel cluster forken of verplaatsen

Bewerkingen op een heel cluster werken op de hele omgeving met al haar repository's:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

De kopie is crashconsistent, net als na een stroomonderbreking. Standaard bewaart een clusterfork schrijfbewerkingen in een tijdelijke overlay (`--writes local`). Geef `--writes ceph` mee voor een duurzame kloon. De bestemming van een fork moet een ander cluster zijn, omdat twee clusters niet één host kunnen delen.

## Gerelateerd

- [Kubernetes-clusters](/nl/docs/kubernetes-clusters): declareren, inrichten, schalen en snapshots maken
- [Kubernetes-platform](/nl/docs/kubernetes-platform): opslag, distributie, registry en URL's
- [Netwerken](/nl/docs/networking)
- [Architectuur](/nl/docs/architecture)
