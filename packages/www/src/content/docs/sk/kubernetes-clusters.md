---
title: "Klastre Kubernetes"
description: "Deklarovanie, vytváranie, škálovanie, snímkovanie a odstraňovanie klastrov pomocou rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: sk
sourceHash: "cb5828c9e951fc17"
---

# Klastre Kubernetes

Klaster je pomenovaná množina skupín uzlov v súkromnej sieti. Najprv sa deklaruje v konfigurácii a až potom sa vytvorí. Táto stránka opisuje príkazy životného cyklu. Model a forky opisuje [Kubernetes](/sk/docs/kubernetes).

## Vytvorenie klastra

1. Deklarujte klaster a jeho skupiny uzlov. Zatiaľ sa nič nevytvorí:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Špecifikácia skupiny je `name:role:count[:size]`. Roly sú `ceph`, `k8s-server`, `k8s-agent` a `hyperconverged`. Klaster má jeden riadiaci server: ak ich deklarujete viacero, nainštaluje sa iba prvý. Hyperkonvergované uzly prevádzkujú úložisko aj Kubernetes spolu a zapínajú sa len výslovne, pretože obe zložky súperia o pamäť.

2. Vytvorte stroje, na každom nastavte agenta Rediacc a nainštalujte komponenty, ako prvý Ceph:

   ```bash
   rdc cluster create prod
   ```

Cloudoví poskytovatelia vytvárajú stroje cez OpenTofu, rovnako ako `rdc machine provision`. `--provider kvm` vytvorí lokálny testovací klaster (pozrite si [Experimentálne VM](/sk/docs/experimental-vms)).

## Kontrola a zmena klastra

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Skupiny `k8s-agent` sa škálujú na mieste. Rozšírenie skupiny týmto spôsobom funguje zatiaľ len s `--provider kvm`. U cloudového poskytovateľa najprv vytvorte stroj a pridajte ho príkazom `rdc cluster join`. Skupina `ceph` sa rozširuje priamo pomocou cephadm.

## Získanie kubeconfig

```bash
rdc cluster kubeconfig prod
```

Súbor kubeconfig sa na požiadanie stiahne cez SSH a uloží sa lokálne s oprávneniami iba pre vlastníka. Do konfiguračného súboru sa nikdy neukladá.

## Snímka klastra

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Snímka zahŕňa všetky dátové úložiská na Ceph v jednom okamihu a nič nezastavuje. Je konzistentná ako po páde: ak má obsahovať konkrétny zápis, najprv ho synchronizujte na disk. Dátové úložiská na lokálnom backende sa uvádzajú ako mimo snímky.

## Súvisiace

- [Kubernetes](/sk/docs/kubernetes)
- [Platforma Kubernetes](/sk/docs/kubernetes-platform)
- [Nastavenie stroja](/sk/docs/setup)
