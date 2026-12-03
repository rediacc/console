---
title: "Piattaforma Kubernetes"
description: "Storage, distribuzioni supportate, registry delle immagini, URL dei servizi e software di terze parti incluso nei cluster Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: it
sourceHash: "aadc7f5875e60126"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Piattaforma Kubernetes

Questa pagina descrive ciò che un cluster Rediacc offre sotto i carichi di lavoro: lo storage, la distribuzione Kubernetes, il recupero delle immagini e gli URL dei servizi. Per i comandi, vedi [Kubernetes](/it/docs/kubernetes) e [Cluster Kubernetes](/it/docs/kubernetes-clusters).

## Storage

Ogni volume persistente è un'unità copy-on-write separata, quindi ogni repository si clona indipendentemente dagli altri. Esistono due backend:

- **Ceph.** Ogni volume è un'immagine a blocchi Ceph. Il pool Ceph viene creato da renet fuori da Kubernetes, e ogni cluster e ogni fork ottiene un proprio namespace per l'isolamento. Ceph supporta anche i normali repository Docker, e un fork di cluster clona le immagini sotto Kubernetes.
- **Locale.** Senza Ceph, ogni volume è un piccolo file immagine copy-on-write nel datastore della macchina, clonato al fork.

Vedi [Riferimento del server](/it/docs/server-reference-storage) per i comandi del datastore.

## Distribuzione

| Distribuzione | Stato |
|---|---|
| k3s | Predefinita, incorporata e installata da renet. Il suo Traefik e il load balancer inclusi sono disattivati a favore del proxy Rediacc. |
| Esterna | Porta un kubeconfig. Funzionano i controlli di integrità e l'accesso al kubeconfig, mentre i comandi del ciclo di vita segnalano di non essere applicabili. |

Il fork e la migrazione di un cluster rifiutano di eseguire su una distribuzione che non può incorporare il proprio stato, con un errore chiaro.

## Registry delle immagini

Una cache pull-through facoltativa sui nodi di controllo evita i limiti di frequenza a monte e i pull negati. Mette in cache docker.io, ghcr.io e quay.io. Un mirror peer-to-peer permette ai nodi di condividere le immagini già scaricate, e si attiva con `rdc cluster create --embedded-registry`. Il registry è solo una cache, e fork e spostamenti portano le immagini che il cluster possiede già.

## URL dei servizi

Gli URL dei repository Kubernetes mettono il namespace nell'etichetta più a sinistra e il cluster nella seconda:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Namespace e fork ereditano il certificato wildcard e il record DNS del genitore, quindi gli URL dei fork sono attivi subito. Il router scopre i servizi annotati con valori `rediacc.*`, l'equivalente Kubernetes delle etichette Docker. Vedi [Networking](/it/docs/networking).

## Software di terze parti

Rediacc distribuisce diversi binari di terze parti, tra cui k3s. Stampa le loro versioni, licenze e URL dei sorgenti:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Correlati

- [Kubernetes](/it/docs/kubernetes)
- [Cluster Kubernetes](/it/docs/kubernetes-clusters)
- [Architettura](/it/docs/architecture)
