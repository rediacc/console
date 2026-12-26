---
title: Opslag en versleuteling
description: Hoe repository's in rust worden versleuteld met een sleutel die in de configuratie van de klant wordt bewaard, de twee datastore-backends en Kubernetes-repository's
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: nl
sourceHash: "f5d9b49f65289ae0"
---

# Opslag en versleuteling

Op beide opslag-backends wordt elke repository in rust versleuteld met een eigen sleutel, en die sleutel wordt in de configuratie van de klant bewaard. Repository's staan in een datastore per machine. Deze pagina beschrijft wat de versleuteling beschermt, de twee datastore-backends en Kubernetes-repository's. Zie [Architectuur](/nl/docs/architecture) voor het ontwerp als geheel.

Repository's worden opgeslagen in de datastore van de server (standaard `/mnt/rediacc`). Elke repository:

1. Heeft een willekeurig gegenereerde wachtwoordzin, de schijfsleutel.
2. Is als geheel versleuteld: applicatiegegevens, Docker-images en volumes.
3. Is alleen ontgrendeld zolang ze aangekoppeld is, en alleen met haar schijfsleutel.

De schijfsleutel wordt in de CLI-configuratie opgeslagen en **nooit** op de server. Zolang de app gestopt en vergrendeld is, kan dus niemand de gegevens zonder de schijfsleutel lezen, ook niet met root op de server of met een kopie van de schijven. Zolang de app draait, kan iemand met root op de server dat wel. Als autostart is ingeschakeld, blijft er een tweede sleutel op de server achter, zodat de repository bij het opstarten wordt aangekoppeld. Zie [Autostart](/nl/docs/services-autostart).

## Opslag-backends

De backend wordt eenmalig gekozen, bij het aanmaken van de datastore.

| Backend | Waar de gegevens staan | Forks |
|---|---|---|
| **Local** (standaard) | Een datastore op de eigen schijf van de machine | Binnen seconden klaar, ongeacht de grootte, met alleen extra schijfruimte voor wat in de fork verandert |
| **Ceph RBD** | Een image op een extern Ceph-cluster | Hetzelfde, en met `rdc datastore fork` kan een hele datastore in één keer worden geforkt |

Beide backends bieden hetzelfde repositorymodel, dus `repo`-opdrachten, back-ups en forks werken op dezelfde manier. Met Ceph zijn tenants binnen het Ceph-cluster van elkaar geïsoleerd. Op beide backends wordt elke repository met een eigen sleutel versleuteld. Het Ceph-volume eronder wordt niet nog een keer versleuteld. Zie [Machine instellen](/nl/docs/setup) om een backend te initialiseren en de [serverreferentie](/nl/docs/server-reference) voor de datastore-opdrachten.

## Kubernetes-repository's

Een machine kan ook **clusters** hosten. Het cluster is de container, en een Kubernetes-repository is een namespace daarbinnen.

- Een cluster, inclusief de toestand en de gegevens, wordt als één geheel geforkt en gemigreerd.
- Een Kubernetes-repository is de namespace `<repo>` plus haar volumes. De persistente volumes van elke repository worden onafhankelijk van de andere geforkt.
- `KUBECONFIG` wordt op dezelfde manier geïnjecteerd als `DOCKER_HOST` bij Docker-repository's.

`rdc cluster fork` kloont een hele cluster, inclusief de gegevens, en `rdc cluster migrate` verplaatst het cluster met een korte omschakeling naar een andere machine op dezelfde Ceph-opslag. Zie [Kubernetes](/nl/docs/kubernetes) voor het model, de opdrachten en de gemeten omschakeltijden.

## Gerelateerd

- [Architectuur](/nl/docs/architecture)
- [Machine instellen](/nl/docs/setup)
- [Kubernetes](/nl/docs/kubernetes)
