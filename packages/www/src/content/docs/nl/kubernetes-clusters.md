---
title: "Kubernetes-clusters"
description: "Declareer, provisioneer, schaal en verwijder clusters en maak er snapshots van met rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: nl
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes-clusters

Een cluster is een benoemde verzameling nodepools op een privénetwerk. Eerst declareert u het in de configuratie, daarna provisioneert u het. Deze pagina behandelt de opdrachten voor de levenscyclus. Zie [Kubernetes](/nl/docs/kubernetes) voor het model en de forks.

## Een cluster aanmaken

1. Declareer het cluster en de pools. Er wordt nog niets geprovisioneerd:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Een poolspecificatie is `name:role:count[:size]`. De rollen zijn `ceph`, `k8s-server`, `k8s-agent` en `hyperconverged`. Een cluster heeft één besturingsserver: van meerdere opgegeven servers wordt alleen de eerste geïnstalleerd. Hyperconverged-nodes draaien opslag en Kubernetes samen en moet u expliciet kiezen, omdat de twee om geheugen concurreren.

2. Provisioneer de machines, zet op elke machine de Rediacc-agent op en installeer de onderdelen, Ceph eerst:

   ```bash
   rdc cluster create prod
   ```

Bij cloudproviders verloopt het provisioneren via OpenTofu, net als bij `rdc machine provision`. `--provider kvm` maakt een lokaal testcluster aan (zie [Experimentele VM's](/nl/docs/experimental-vms)).

## Een cluster bekijken en wijzigen

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent`-pools schaalt u in het bestaande cluster. Een pool op deze manier vergroten werkt voorlopig alleen met `--provider kvm`. Bij een cloudprovider maakt u eerst de machine aan en voegt u die toe met `rdc cluster join`. Een `ceph`-pool vergroot u rechtstreeks met cephadm.

## Een kubeconfig ophalen

```bash
rdc cluster kubeconfig prod
```

De kubeconfig wordt op aanvraag via SSH opgehaald en lokaal bewaard met rechten voor alleen de eigenaar. Hij wordt nooit in het configuratiebestand opgeslagen.

## Een snapshot van een cluster maken

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

De snapshot omvat elke datastore op Ceph op één moment en stopt niets. Hij is crash-consistent: moet een bepaalde schrijfactie er zeker in zitten, synchroniseer die dan eerst. Datastores op de lokale backend worden vermeld als niet in de snapshot opgenomen.

## Gerelateerd

- [Kubernetes](/nl/docs/kubernetes)
- [Kubernetes-platform](/nl/docs/kubernetes-platform)
- [Machine instellen](/nl/docs/setup)
