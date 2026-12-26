---
title: "Kubernetes-klusterit"
description: "Määrittele, pystytä, skaalaa, ota tilannevedoksia ja poista klustereita komennolla rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: fi
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes-klusterit

Klusteri on nimetty joukko solmuvarantoja yksityisessä verkossa. Se määritellään ensin konfiguraatioon ja pystytetään sen jälkeen. Tällä sivulla kuvataan elinkaaren komennot. Mallista ja haaraumista kerrotaan sivulla [Kubernetes](/fi/docs/kubernetes).

## Luo klusteri

1. Määrittele klusteri ja sen varannot. Mitään ei vielä pystytetä:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Varannon määrittely on muotoa `name:role:count[:size]`. Roolit ovat `ceph`, `k8s-server`, `k8s-agent` ja `hyperconverged`. Klusterissa on yksi ohjauspalvelin: jos niitä on määritelty useita, vain ensimmäinen asennetaan. Hyperkonvergoiduissa solmuissa tallennus ja Kubernetes toimivat yhdessä. Ne on valittava erikseen, koska nämä kaksi kilpailevat muistista.

2. Pystytä koneet, ota Rediacc-agentti käyttöön jokaisella ja asenna komponentit, Ceph ensin:

   ```bash
   rdc cluster create prod
   ```

Pilvipalvelujen tarjoajilla pystytys tapahtuu OpenTofun kautta, kuten komennossa `rdc machine provision`. `--provider kvm` luo paikallisen testiklusterin (katso [Kokeelliset virtuaalikoneet](/fi/docs/experimental-vms)).

## Tarkastele ja muuta klusteria

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent`-varannot skaalautuvat paikallaan. Varannon kasvattaminen tällä tavalla toimii toistaiseksi vain valinnalla `--provider kvm`. Pilvipalvelussa luo ensin kone ja lisää se komennolla `rdc cluster join`. `ceph`-varantoa kasvatetaan suoraan cephadm-työkalulla.

## Hae kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig haetaan tarvittaessa SSH:n kautta ja tallennetaan paikalliseen välimuistiin niin, että vain omistajalla on oikeudet siihen. Sitä ei koskaan tallenneta konfiguraatiotiedostoon.

## Ota klusterista tilannevedos

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Tilannevedos kattaa kaikki Ceph-pohjaiset tietovarastot samalla hetkellä eikä pysäytä mitään. Se on kaatumisen suhteen eheä: jos jonkin tietyn kirjoituksen on oltava mukana, synkronoi se ensin. Paikallista taustajärjestelmää käyttävät tietovarastot luetellaan tilannevedoksen ulkopuolisina.

## Aiheeseen liittyvää

- [Kubernetes](/fi/docs/kubernetes)
- [Kubernetes-alusta](/fi/docs/kubernetes-platform)
- [Koneen käyttöönotto](/fi/docs/setup)
