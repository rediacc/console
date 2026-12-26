---
title: "Clustery Kubernetes"
description: "Deklarace, zřízení, škálování, snímkování a odstranění clusterů pomocí rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: cs
sourceHash: "cb5828c9e951fc17"
---

# Clustery Kubernetes

Cluster je pojmenovaná sada skupin uzlů v soukromé síti. Nejprve se deklaruje v konfiguraci a potom se zřídí. Tato stránka popisuje příkazy životního cyklu. Model a forky vysvětluje stránka [Kubernetes](/cs/docs/kubernetes).

## Vytvoření clusteru

1. Deklarujte cluster a jeho skupiny uzlů. Zatím se nic nezřizuje:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Skupina uzlů se zapisuje jako `name:role:count[:size]`. Role jsou `ceph`, `k8s-server`, `k8s-agent` a `hyperconverged`. Cluster má jeden řídicí server: z několika uvedených se nainstaluje jen první. Hyperkonvergované uzly provozují úložiště i Kubernetes zároveň a musíte je zvolit výslovně, protože obojí soupeří o paměť.

2. Zřiďte stroje, na každém nastavte agenta Rediacc a nainstalujte komponenty, nejprve Ceph:

   ```bash
   rdc cluster create prod
   ```

Stroje u poskytovatelů cloudu se zřizují přes OpenTofu, stejně jako `rdc machine provision`. `--provider kvm` vytvoří místní testovací cluster (viz [Experimentální virtuální stroje](/cs/docs/experimental-vms)).

## Kontrola a úprava clusteru

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Skupiny `k8s-agent` se škálují na místě. Rozšíření skupiny tímto způsobem zatím funguje jen s `--provider kvm`. U cloudového poskytovatele nejprve vytvořte stroj a přidejte ho příkazem `rdc cluster join`. Skupinu `ceph` rozšiřujte přímo nástrojem cephadm.

## Získání souboru kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig se na vyžádání stáhne přes SSH a uloží se do místní mezipaměti s oprávněním jen pro vlastníka. Do konfiguračního souboru se nikdy neukládá.

## Snímek clusteru

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Snímek zachytí v jednom okamžiku všechna datová úložiště postavená na Ceph a nic nezastaví. Odpovídá stavu po náhlém pádu systému (crash-consistent): pokud v něm musí být určitý zápis, nejprve ho synchronizujte na disk. Datová úložiště na místním backendu se vypíšou jako nezahrnutá do snímku.

## Související

- [Kubernetes](/cs/docs/kubernetes)
- [Platforma Kubernetes](/cs/docs/kubernetes-platform)
- [Nastavení stroje](/cs/docs/setup)
