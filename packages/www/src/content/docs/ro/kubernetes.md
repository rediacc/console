---
title: "Kubernetes"
description: "Rulați Kubernetes cu același model de depozite ca la Docker: un depozit este un namespace, iar un cluster pornit poate fi copiat ca fork sau mutat, împreună cu datele."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: ro
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Clusterele Kubernetes urmează același model ca depozitele Docker. Un cluster este un set de sisteme cu un nume, un depozit este un namespace din acesta, iar forkurile copiază datele instantaneu. Un cluster pornit, împreună cu datele lui, poate fi copiat ca fork sau mutat pe alt sistem cu aceeași stocare Ceph, cu o comutare scurtă. Sarcinile de lucru repornesc la destinație, deci este o comutare cu durată măsurată, nu fără indisponibilitate. Mutarea într-un cluster cu altă stocare Ceph este experimentală: comanda o permite, dar nu a fost demonstrată de la un capăt la altul.

Clusterul rulează [k3s](https://k3s.io/), instalat și administrat de Rediacc.

## Concepte

| Concept | Depozit Docker | Depozit Kubernetes |
|---|---|---|
| Mediul de rulare | Daemon Docker izolat | Namespace într-un cluster |
| Variabilă de mediu | `DOCKER_HOST` | `KUBECONFIG` |
| Implementat prin | `renet compose` în Rediaccfile | Fișierele din `manifests/`, aplicate de `rdc repo up` |
| Fork | Copie a depozitului | Copie a namespace-ului și a volumelor lui |
| Copia întregului ansamblu | Nu se aplică | `rdc cluster fork`, `rdc cluster migrate` |

Nodurile clusterului sunt înregistrate ca sisteme obișnuite, cu numele `<cluster>-<pool>-<n>`. Comenzile de stare și de terminal funcționează pe ele fără modificări. Backupurile într-un spațiu de backup acoperă doar depozitele Docker: depozitele dintr-un cluster nu sunt incluse.

## Crearea unui depozit într-un cluster

Locul în care se află depozitul îi stabilește mediul de rulare. Nu există o opțiune pentru tip.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Majoritatea comenzilor pentru depozite acceptă un depozit Kubernetes și îi stabilesc singure locul: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` și celelalte. Pentru a folosi `kubectl` direct:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Implementarea pe un cluster

`rdc repo up` aplică fiecare fișier din folderul `manifests/` al depozitului în namespace-ul acestuia și apoi rulează `up()` din Rediaccfile. Subfolderele nu sunt citite. Rediaccfile nu are nevoie de nicio comandă pentru manifeste:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` este setat în ambele funcții, iar `DOCKER_HOST` nu. Un Rediaccfile care conține `renet compose` este refuzat pe un cluster, deci un singur Rediaccfile nu poate deservi și un sistem, și un cluster. Rediacc nu transformă un fișier compose în manifeste.

## Fork al unui depozit

```bash
rdc repo fork orders --tag joseph
```

Comanda creează namespace-ul `orders-joseph` în același cluster, copiază toate volumele și implementează sarcinile de lucru. Cu un token Cloudflare, URL-ul forkului este activ imediat, sub certificatul wildcard al părintelui. Forkurile copiază întotdeauna datele și durează câteva secunde, indiferent de volumul lor. Consultați [Rețea](/ro/docs/networking) pentru URL-uri.

## Fork sau mutare pentru un cluster întreg

Operațiunile pe întregul cluster acționează asupra întregului ansamblu, cu toate depozitele lui:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Copia este consistentă ca după o pană de curent. Implicit, un fork de cluster păstrează scrierile într-un strat temporar suprapus (`--writes local`). Transmiteți `--writes ceph` pentru o clonă durabilă. Destinația unui fork trebuie să fie un alt cluster, deoarece două clustere nu pot folosi aceeași gazdă.

## Pagini conexe

- [Clustere Kubernetes](/ro/docs/kubernetes-clusters): declarare, provizionare, scalare și instantanee
- [Platforma Kubernetes](/ro/docs/kubernetes-platform): stocare, distribuție, registry și URL-uri
- [Rețea](/ro/docs/networking)
- [Arhitectură](/ro/docs/architecture)
