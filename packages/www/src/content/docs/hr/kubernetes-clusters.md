---
title: "Kubernetes klasteri"
description: "Deklarirajte, pripremite, skalirajte, snimite i uklonite klastere naredbom rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: hr
sourceHash: "155c44d3026e15c4"
---

# Kubernetes klasteri

Klaster je imenovani skup grupa čvorova u privatnoj mreži. Najprije se deklarira u konfiguraciji, a zatim priprema. Ova stranica opisuje naredbe za životni ciklus. Za model i forkove pogledajte [Kubernetes](/hr/docs/kubernetes).

## Stvaranje klastera

1. Deklarirajte klaster i njegove grupe čvorova. Još se ništa ne priprema:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:3
   ```

   Specifikacija grupe je `name:role:count[:size]`. Uloge su `ceph`, `k8s-server`, `k8s-agent` i `hyperconverged`. Hiperkonvergirani čvorovi zajedno izvode pohranu i Kubernetes i morate ih izričito odabrati jer se to dvoje natječe za memoriju.

2. Pripremite strojeve, postavite Rediacc agenta na svaki i instalirajte komponente, najprije Ceph:

   ```bash
   rdc cluster create prod
   ```

Pružatelji usluga u oblaku pripremaju strojeve putem alata OpenTofu, kao i naredba `rdc machine provision`. `--provider kvm` stvara lokalni testni klaster (pogledajte [Eksperimentalni virtualni strojevi](/hr/docs/experimental-vms)).

## Pregled i izmjena klastera

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool k8s --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Grupe `k8s-agent` skaliraju se na mjestu. Grupa `ceph` povećava se izravno alatom cephadm.

## Dohvaćanje datoteke kubeconfig

```bash
rdc cluster kubeconfig prod
```

Datoteka kubeconfig dohvaća se preko SSH-a po potrebi i sprema lokalno s dopuštenjima samo za vlasnika. Nikad se ne sprema u konfiguracijsku datoteku.

## Snimka stanja klastera

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Snimka stanja obuhvaća sva spremišta podataka na sustavu Ceph u istom trenutku i ništa ne zaustavlja. Dosljedna je kao nakon pada sustava: ako određeni zapis mora biti uključen, najprije ga sinkronizirajte na disk. Spremišta podataka s lokalnom pozadinom navode se kao ona izvan snimke.

## Povezano

- [Kubernetes](/hr/docs/kubernetes)
- [Kubernetes platforma](/hr/docs/kubernetes-platform)
- [Postavljanje stroja](/hr/docs/setup)
