---
title: "Kubernetes-kluster"
description: "Deklarera, provisionera, skala, ta ögonblicksbilder av och ta bort kluster med rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: sv
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes-kluster

Ett kluster är en namngiven uppsättning nodpooler på ett privat nätverk. Det deklareras först i konfigurationen och provisioneras sedan. Den här sidan går igenom kommandona för klustrets livscykel. Modellen och forkar beskrivs i [Kubernetes](/sv/docs/kubernetes).

## Skapa ett kluster

1. Deklarera klustret och dess pooler. Inget provisioneras än:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   En poolspecifikation är `name:role:count[:size]`. Rollerna är `ceph`, `k8s-server`, `k8s-agent` och `hyperconverged`. Ett kluster har en styrserver: av flera deklarerade installeras bara den första. Hyperkonvergerade noder kör lagring och Kubernetes tillsammans och måste väljas uttryckligen, eftersom de två konkurrerar om minnet.

2. Provisionera maskinerna, sätt upp Rediacc-agenten på var och en och installera komponenterna, Ceph först:

   ```bash
   rdc cluster create prod
   ```

Molnleverantörer provisioneras med OpenTofu, på samma sätt som med `rdc machine provision`. `--provider kvm` skapar ett lokalt testkluster (se [Experimentella virtuella maskiner](/sv/docs/experimental-vms)).

## Granska och ändra ett kluster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Pooler av typen `k8s-agent` skalas på plats. Att utöka en pool på det här sättet fungerar hittills bara med `--provider kvm`. Hos en molnleverantör skapar du först maskinen och lägger till den med `rdc cluster join`. En `ceph`-pool utökar du direkt med cephadm.

## Hämta en kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig-filen hämtas över SSH vid behov och cachas lokalt med behörighet bara för ägaren. Den sparas aldrig i konfigurationsfilen.

## Ta en ögonblicksbild av ett kluster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Ögonblicksbilden omfattar alla Ceph-baserade datalager vid en och samma tidpunkt och stoppar ingenting. Den är kraschkonsistent: synkronisera först en viss skrivning om den måste vara med. Datalager på den lokala backenden listas som ej med i ögonblicksbilden.

## Relaterat

- [Kubernetes](/sv/docs/kubernetes)
- [Kubernetes-plattformen](/sv/docs/kubernetes-platform)
- [Konfigurera en maskin](/sv/docs/setup)
