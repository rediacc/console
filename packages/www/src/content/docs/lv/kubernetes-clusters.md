---
title: "Kubernetes klasteri"
description: "Deklarējiet, izveidojiet, mērogojiet, fiksējiet momentuzņēmumos un noņemiet klasterus ar rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: lv
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes klasteri

Klasteris ir nosaukta mezglu pūlu kopa privātā tīklā. Vispirms to deklarē konfigurācijā un pēc tam izveido. Šajā lapā aprakstītas dzīves cikla komandas. Par modeli un atzarojumiem skatiet [Kubernetes](/lv/docs/kubernetes).

## Klastera izveide

1. Deklarējiet klasteri un tā pūlus. Vēl nekas netiek izveidots:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Pūla specifikācija ir `name:role:count[:size]`. Lomas ir `ceph`, `k8s-server`, `k8s-agent` un `hyperconverged`. Klasterim ir viens vadības serveris: ja deklarēti vairāki, tiek uzstādīts tikai pirmais. Hiperkonverģētie mezgli vienlaikus darbina krātuvi un Kubernetes, un tie jāizvēlas apzināti, jo abi konkurē par atmiņu.

2. Sagatavojiet ierīces, iestatiet katrā Rediacc aģentu un instalējiet komponentes, vispirms Ceph:

   ```bash
   rdc cluster create prod
   ```

Mākoņpakalpojumu sniedzēji resursus izveido ar OpenTofu, tāpat kā `rdc machine provision`. `--provider kvm` izveido lokālu testa klasteri (skatiet [Eksperimentālās virtuālās mašīnas](/lv/docs/experimental-vms)).

## Klastera apskate un izmaiņas

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Pūlus `k8s-agent` var mērogot uz vietas. Šādi palielināt pūlu pagaidām var tikai ar `--provider kvm`. Pie mākoņa pakalpojumu sniedzēja vispirms izveidojiet ierīci un pievienojiet to ar `rdc cluster join`. Pūlu `ceph` paplašina tieši ar cephadm.

## Kubeconfig iegūšana

```bash
rdc cluster kubeconfig prod
```

Kubeconfig pēc pieprasījuma tiek iegūts caur SSH un saglabāts lokālajā kešatmiņā ar piekļuvi tikai īpašniekam. Konfigurācijas failā tas nekad netiek glabāts.

## Klastera momentuzņēmums

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Momentuzņēmums vienā mirklī aptver visas uz Ceph balstītās datu krātuves un neko neaptur. Tas atbilst stāvoklim pēc avārijas (crash-consistent): ja kādam konkrētam ierakstam jābūt iekļautam, vispirms to sinhronizējiet. Datu krātuves lokālajā aizmugursistēmā ir uzskaitītas kā momentuzņēmumā neiekļautas.

## Saistītās lapas

- [Kubernetes](/lv/docs/kubernetes)
- [Kubernetes platforma](/lv/docs/kubernetes-platform)
- [Ierīces iestatīšana](/lv/docs/setup)
