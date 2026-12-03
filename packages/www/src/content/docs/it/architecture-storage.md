---
title: Storage e cifratura
description: Come i repository vengono cifrati con LUKS, i due backend del datastore e i repository Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: it
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Storage e cifratura

Un repository è un'immagine disco cifrata con LUKS, conservata in un datastore per macchina. Questa pagina tratta il modello di cifratura, i due backend del datastore e i repository Kubernetes. Per la progettazione complessiva, vedi [Architettura](/it/docs/architecture).

## Cifratura LUKS

Nel datastore del server (predefinito `/mnt/rediacc`) ogni repository:

1. Ha una passphrase di cifratura generata a caso, chiamata credenziale.
2. È un unico file immagine, `{datastore}/repos/{guid}.img`.
3. Viene aperto con `cryptsetup` quando si accede.

La credenziale è memorizzata nella configurazione della CLI e **mai** sul server, quindi senza di essa i dati non possono essere letti. Con l'avvio automatico attivo, sul server resta un keyfile secondario in modo che il repository venga montato all'avvio.

## Backend di storage

Il backend si sceglie una sola volta, al momento di `datastore init`.

| Backend | Dove risiedono i byte | Come funziona un fork |
|---|---|---|
| **Locale** (predefinito) | Un filesystem BTRFS su loop sul disco della macchina, con le immagini LUKS all'interno | Un solo `cp --reflink=always` |
| **Ceph RBD** | Un'immagine RBD di un cluster Ceph esterno con BTRFS semplice sopra | Snapshot RBD, protezione e clone |

Entrambi i backend offrono lo stesso modello di repository, quindi i comandi `repo`, i backup e i fork si comportano in modo identico. Con Ceph, LUKS non viene usato a livello di datastore e l'isolamento per tenant deriva dai namespace RADOS. Vedi [Configurazione della macchina](/it/docs/setup) per inizializzare ciascun backend e [Riferimento del server](/it/docs/server-reference) per i comandi del datastore.

## Repository Kubernetes

Una macchina può ospitare anche dei **cluster**. Il cluster è il contenitore, e un repo Kubernetes è un namespace al suo interno.

- Lo stato del cluster di ogni nodo risiede in un file immagine copy-on-write, quindi un cluster si clona e si migra come un insieme di immagini.
- Un repo Kubernetes è il namespace `<repo>` più i suoi volumi. Anche i volumi persistenti sono unità copy-on-write separate, il che mantiene indipendenti i fork per singolo repo.
- `KUBECONFIG` viene iniettato nello stesso modo in cui `DOCKER_HOST` lo è per i repository Docker.

`rdc cluster fork` clona un intero cluster, dati compresi, e `rdc cluster migrate` lo sposta su un'altra macchina o datacenter con un breve cutover. Vedi [Kubernetes](/it/docs/kubernetes) per il modello, i comandi e i tempi di cutover misurati.

## Correlati

- [Architettura](/it/docs/architecture)
- [Configurazione della macchina](/it/docs/setup)
- [Kubernetes](/it/docs/kubernetes)
