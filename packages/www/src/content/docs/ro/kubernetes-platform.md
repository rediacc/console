---
title: "Platforma Kubernetes"
description: "Stocare, distribuții acceptate, registrul de imagini, URL-urile serviciilor și software-ul terț inclus pentru clusterele Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: ro
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Platforma Kubernetes

Această pagină descrie ce oferă un cluster Rediacc dedesubtul sarcinilor de lucru: stocarea, distribuția Kubernetes, descărcarea imaginilor și URL-urile serviciilor. Pentru comenzi, consultați [Kubernetes](/ro/docs/kubernetes) și [Clustere Kubernetes](/ro/docs/kubernetes-clusters).

## Stocare

Volumele persistente ale fiecărui depozit pot fi copiate prin fork independent de ale celorlalte, iar un fork împarte datele neschimbate cu sursa sa, așa că este gata în câteva secunde. Există două backenduri:

- **Ceph.** Volumele sunt imagini de bloc Ceph. Rediacc provizionează pool-ul Ceph în afara Kubernetes, iar fiecare cluster și fiecare fork primește propriul spațiu de nume, pentru izolare. Ceph stă și la baza depozitelor Docker simple.
- **Local.** Fără Ceph, fiecare volum se află în datastore-ul sistemului.

Consultați [Referința serverului: stocare](/ro/docs/server-reference-storage) pentru comenzile datastore.

## Distribuție

| Distribuție | Stare |
|---|---|
| k3s | Implicită, inclusă și instalată de Rediacc. Traefik și load balancer-ul incluse în ea sunt dezactivate în favoarea proxy-ului Rediacc. |
| Externă | Folosiți propriul kubeconfig. Verificările de stare și accesul prin kubeconfig funcționează, iar comenzile de ciclu de viață raportează că nu se aplică. |

Comenzile de fork și de migrare a clusterului refuză să ruleze pe o distribuție care nu își poate include starea, cu o eroare clară.

## Registrul de imagini

Un cache pull-through opțional pe nodurile de control evită limitele de rată ale sursei și descărcările refuzate. Păstrează în cache docker.io, ghcr.io și quay.io. O oglindă peer-to-peer permite nodurilor să își împartă imaginile deja descărcate și se activează cu `rdc cluster create --embedded-registry`. Registrul este doar un cache, iar forkurile și mutările transportă imaginile pe care clusterul le are deja.

## URL-urile serviciilor

URL-urile depozitelor Kubernetes pun spațiul de nume în prima etichetă din stânga și clusterul în a doua:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Cu un token Cloudflare, un singur certificat wildcard și o singură înregistrare DNS acoperă clusterul. Spațiile de nume și forkurile moștenesc certificatul wildcard și înregistrarea DNS ale părintelui, așa că URL-urile forkurilor sunt active imediat. Fără token, fiecare adresă primește [un certificat propriu](/ro/docs/networking-tls). Routerul descoperă serviciile adnotate cu valori `rediacc.*`, echivalentul Kubernetes al etichetelor Docker. Consultați [Rețea](/ro/docs/networking).

## Software terț

Rediacc livrează mai multe binare terțe, printre care k3s. Afișați versiunile, licențele și URL-urile surselor:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Pagini conexe

- [Kubernetes](/ro/docs/kubernetes)
- [Clustere Kubernetes](/ro/docs/kubernetes-clusters)
- [Arhitectură](/ro/docs/architecture)
