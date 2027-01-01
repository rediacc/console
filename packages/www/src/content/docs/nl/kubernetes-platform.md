---
title: "Kubernetes-platform"
description: "Opslag, ondersteunde distributies, image-registry, service-URL's en meegeleverde software van derden voor Rediacc-clusters."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: nl
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes-platform

Deze pagina beschrijft wat een Rediacc-cluster onder de workloads biedt: opslag, de Kubernetes-distributie, het ophalen van images en service-URL's. Zie voor de opdrachten [Kubernetes](/nl/docs/kubernetes) en [Kubernetes-clusters](/nl/docs/kubernetes-clusters).

## Opslag

De persistente volumes van elke repository worden onafhankelijk van de andere geforkt, en een fork deelt ongewijzigde gegevens met zijn bron, dus hij is binnen seconden klaar. Er zijn twee backends:

- **Ceph.** Volumes zijn Ceph-blockimages. Rediacc richt de Ceph-pool buiten Kubernetes in, en elk cluster en elke fork krijgt voor de isolatie een eigen namespace. Ceph kan ook de opslag voor gewone Docker-repository's leveren.
- **Lokaal.** Zonder Ceph staat elk volume in de datastore van de machine.

Zie [Serverreferentie: opslag](/nl/docs/server-reference-storage) voor de opdrachten van de datastore.

## Distributie

| Distributie | Status |
|---|---|
| k3s | Standaard, ingebouwd en geïnstalleerd door Rediacc. De meegeleverde Traefik en load balancer zijn uitgeschakeld ten gunste van de Rediacc-proxy. |
| Extern | Gebruik uw eigen kubeconfig. Gezondheidscontroles en toegang via kubeconfig werken, en opdrachten voor de levenscyclus melden dat ze niet van toepassing zijn. |

Op een distributie die haar toestand niet kan inbedden, worden het forken en migreren van een cluster met een duidelijke fout geweigerd.

## Image-registry

Een optionele pull-through-cache op de control nodes voorkomt frequentielimieten en geweigerde pulls bij de bron. Die cachet docker.io, ghcr.io en quay.io. Met een peer-to-peer-mirror delen nodes images die al zijn opgehaald; u schakelt die in met `rdc cluster create --embedded-registry`. De registry is alleen een cache, en forks en verplaatsingen nemen de images mee die het cluster al heeft.

## Service-URL's

URL's van Kubernetes-repository's zetten de namespace in het meest linkse label en het cluster in het tweede:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Met een Cloudflare-token dekken één wildcardcertificaat en één DNS-record het cluster. Namespaces en forks erven het wildcardcertificaat en het DNS-record van de bovenliggende repository, dus URL's van forks werken meteen. Zonder token krijgt elk adres [een eigen certificaat](/nl/docs/networking-tls). De router ontdekt diensten die zijn voorzien van `rediacc.*`-waarden, de Kubernetes-tegenhanger van Docker-labels. Zie [Netwerken](/nl/docs/networking).

## Software van derden

Rediacc levert meerdere binaire bestanden van derden mee, waaronder k3s. Toon hun versies, licenties en bron-URL's:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Gerelateerd

- [Kubernetes](/nl/docs/kubernetes)
- [Kubernetes-clusters](/nl/docs/kubernetes-clusters)
- [Architectuur](/nl/docs/architecture)
