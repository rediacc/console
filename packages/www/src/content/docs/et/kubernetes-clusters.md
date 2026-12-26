---
title: "Kubernetese klastrid"
description: "Deklareeri, loo, skaleeri, tee hetktõmmis ja eemalda klastrid käsuga rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: et
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Kubernetese klastrid

Klaster on privaatvõrgus asuvate sõlmepoolide nimega hulk. See deklareeritakse esmalt seadistuses ja luuakse hiljem. See leht katab elutsükli käsud. Mudeli ja hargnemiste kohta vaata [Kubernetes](/et/docs/kubernetes).

## Klastri loomine

1. Deklareeri klaster ja selle poolid. Midagi veel ei looda:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Poolimääratlus on `name:role:count[:size]`. Rollid on `ceph`, `k8s-server`, `k8s-agent` ja `hyperconverged`. Klastril on üks juhtserver: kui neid on deklareeritud mitu, paigaldatakse ainult esimene. Hüperkonvergeeritud sõlmed käitavad salvestust ja Kubernetest koos ning on selge vabatahtlik valik, sest need konkureerivad mälu pärast.

2. Loo masinad, seadista igaühes Rediacci agent ja paigalda komponendid, Ceph esimesena:

   ```bash
   rdc cluster create prod
   ```

Pilveteenuse pakkujad luuakse OpenTofu kaudu, nagu teeb `rdc machine provision`. `--provider kvm` loob kohaliku testklastri (vt [Eksperimentaalsed VM-id](/et/docs/experimental-vms)).

## Klastri uurimine ja muutmine

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent` poolid skaleeruvad kohapeal. Pooli kasvatamine sel viisil töötab seni ainult valikuga `--provider kvm`. Pilveteenuse pakkuja juures loo kõigepealt masin ja lisa see käsuga `rdc cluster join`. `ceph` pooli kasvatatakse otse cephadmiga.

## Kubeconfigi hankimine

```bash
rdc cluster kubeconfig prod
```

Kubeconfig tuuakse SSH kaudu nõudmisel ja salvestatakse kohalikult vahemällu ainult omaniku õigustega. Seda ei hoita kunagi seadistusfailis.

## Klastri hetktõmmis

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Hetktõmmis katab iga Cephi toega andmehoidla ühel hetkel ega peata midagi. See on krahhikindel: sünkrooni kindel kirjutus enne, kui see peab kaasa tulema. Kohalikul taustaprogrammil olevad andmehoidlad loetletakse hetktõmmisest välja jäävatena.

## Seotud

- [Kubernetes](/et/docs/kubernetes)
- [Kubernetese platvorm](/et/docs/kubernetes-platform)
- [Masina ülesseadmine](/et/docs/setup)
