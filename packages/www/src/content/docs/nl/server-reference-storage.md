---
title: "Serverreferentie: opslag"
description: "Datastore-backends op een server: lokale schijf of Ceph, wat forks op elk kosten en de deploy-opdracht voor clusternodes."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: nl
sourceHash: "fbbb0debae14fc8c"
---

# Serverreferentie: opslag

Een datastore bevat de repository's van een machine. Hij staat lokaal op de eigen schijf van de machine (de standaard) of op een extern Ceph-cluster. De backend wordt gekozen wanneer de datastore wordt aangemaakt. De opdrachten voor repository's werken op beide hetzelfde. Zie [Serverreferentie: opdrachten](/nl/docs/server-reference-commands) voor het overzicht van de opdrachten.

## Een datastore initialiseren

```bash
# Lokale backend (standaard)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph-backend: de datastore staat op een image in een extern Ceph-cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

De opties en de opdrachten om te verplaatsen en buiten gebruik te stellen staan in [Datastores](/nl/docs/setup-datastore).

## Hoe forks verschillen

- **Lokaal:** elke repository wordt afzonderlijk geforkt met `rdc repo fork`.
- **Ceph:** repository's worden op dezelfde manier geforkt, en een hele datastore kan ook in één keer worden geforkt met `rdc datastore fork {datastore} --tag {tag}`.

In beide gevallen deelt een fork ongewijzigde gegevens met de bron, dus hij is binnen seconden klaar, ongeacht de grootte, en neemt pas extra schijfruimte in naarmate hij verandert. Zie [Architectuur](/nl/docs/architecture) voor het model.

Op beide backends is elke repository versleuteld met een eigen sleutel. Het Ceph-volume eronder wordt niet een tweede keer versleuteld. Het geheugen van een node volgt bij de Ceph-backend de eigen afstelling van het Ceph-cluster. Een tweede machine kan dezelfde datastore alleen-lezen koppelen, wat geschikt is om uit te schalen als er vooral wordt gelezen.

## Ceph-pakketten op openSUSE Leap

Op openSUSE Leap 16.0 installeert Rediacc een vastgezette build van `ceph-common` en `cephadm` uit de upstream OBS-repository. OBS bewaart alleen de laatste build, dus de vastgezette verdwijnt wanneer OBS opnieuw bouwt. Om vanaf een kopie te installeren, zet u één URL op de eerste regel van `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

De mirror moet de OBS-repository ongewijzigd aanbieden, omdat de handtekeningcontroles aan blijven staan. Een opnieuw ondertekende repository wordt geweigerd. De omgevingsvariabele `REDIACC_CEPH_ZYPPER_MIRROR` gaat vóór het bestand, en een ongeldige waarde wordt genegeerd met een regel in het logboek.

## Clusternodes

Op een clusternode hoeft u niets te typen. `rdc repo up` past de bestanden in de map `manifests/` van de repository toe op de namespace ervan. Wilt u `kubectl` gebruiken, voer het dan op het werkstation uit met de kubeconfig van het cluster:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

De werkwijze voor gebruikers staat in [Kubernetes](/nl/docs/kubernetes), aangestuurd door `rdc cluster` en de opdrachten voor repository's.

## Gerelateerd

- [Serverreferentie](/nl/docs/server-reference)
- [Kubernetes-platform](/nl/docs/kubernetes-platform)
- [Machine instellen](/nl/docs/setup)
