---
title: "Kubernetes klasteriai"
description: "Aprašykite, paruoškite, keiskite mastelį, darykite momentines kopijas ir šalinkite klasterius komanda rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: lt
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes klasteriai

Klasteris yra mazgų telkinių rinkinys privačiame tinkle, turintis savo pavadinimą. Pirmiausia jis aprašomas konfigūracijoje, o paskui paruošiamas. Šiame puslapyje aprašytos gyvavimo ciklo komandos. Apie modelį ir atšakas skaitykite puslapyje [Kubernetes](/lt/docs/kubernetes).

## Klasterio sukūrimas

1. Aprašykite klasterį ir jo telkinius. Kol kas niekas neparuošiama:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Telkinio aprašas yra `name:role:count[:size]`. Vaidmenys: `ceph`, `k8s-server`, `k8s-agent` ir `hyperconverged`. Klasteris turi vieną valdymo serverį: jei nurodyti keli, įdiegiamas tik pirmasis. Hyperconverged mazguose duomenų saugykla ir Kubernetes veikia kartu, todėl juos reikia aiškiai pasirinkti: abu varžosi dėl atminties.

2. Paruoškite įrenginius, kiekviename įdiekite Rediacc agentą ir komponentus, pirmiausia Ceph:

   ```bash
   rdc cluster create prod
   ```

Debesijos teikėjų įrenginiai paruošiami per OpenTofu, kaip ir komandos `rdc machine provision` atveju. `--provider kvm` sukuria vietinį bandomąjį klasterį (žr. [Eksperimentinės virtualiosios mašinos](/lt/docs/experimental-vms)).

## Klasterio peržiūra ir keitimas

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent` telkinių dydis keičiamas vietoje. Padidinti telkinį šiuo būdu kol kas galima tik su `--provider kvm`. Pas debesijos tiekėją pirmiausia sukurkite įrenginį ir pridėkite jį komanda `rdc cluster join`. `ceph` telkinys didinamas tiesiogiai su cephadm.

## Kubeconfig gavimas

```bash
rdc cluster kubeconfig prod
```

Kubeconfig paimamas per SSH pagal poreikį ir išsaugomas vietoje su leidimais tik savininkui. Jis niekada neįrašomas į konfigūracijos failą.

## Klasterio momentinė kopija

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Momentinė kopija vienu metu apima visas Ceph pagrindu veikiančias duomenų talpyklas ir nieko nesustabdo. Ji nuosekli kaip po avarijos (crash-consistent): jei konkretus įrašymas turi patekti į kopiją, pirma jį sinchronizuokite. Vietinės posistemės (local backend) duomenų talpyklos nurodomos kaip nepatekusios į momentinę kopiją.

## Susiję puslapiai

- [Kubernetes](/lt/docs/kubernetes)
- [Kubernetes platforma](/lt/docs/kubernetes-platform)
- [Įrenginio sąranka](/lt/docs/setup)
