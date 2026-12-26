---
title: Storage e cifratura
description: Come i repository vengono cifrati a riposo con una chiave conservata nella configurazione del cliente, i due backend del datastore e i repository Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: it
sourceHash: "f5d9b49f65289ae0"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Storage e cifratura

Su entrambi i backend di storage, ogni repository è cifrato a riposo con una propria chiave, e la chiave è conservata nella configurazione del cliente. I repository risiedono in un datastore per macchina. Questa pagina tratta cosa protegge la cifratura, i due backend del datastore e i repository Kubernetes. Per la progettazione complessiva, vedi [Architettura](/it/docs/architecture).

Nel datastore del server (predefinito `/mnt/rediacc`) ogni repository:

1. Ha una passphrase generata a caso, chiamata chiave del disco.
2. È cifrato per intero: dati dell'applicazione, immagini Docker e volumi allo stesso modo.
3. Viene sbloccato solo mentre è montato, e solo con la sua chiave del disco.

La chiave del disco è memorizzata nella configurazione della CLI e **mai** sul server, quindi, mentre l'app è ferma e bloccata, nessuno può leggere i dati senza di essa, nemmeno con accesso root al server o con una copia dei suoi dischi. Mentre l'app è in esecuzione, chi ha accesso root al server può farlo. Con l'avvio automatico attivo, sul server resta una chiave secondaria in modo che il repository venga montato all'avvio. Vedi [Avvio automatico](/it/docs/services-autostart).

## Backend di storage

Il backend si sceglie una sola volta, quando il datastore viene creato.

| Backend | Dove risiedono i dati | Fork |
|---|---|---|
| **Locale** (predefinito) | Un datastore sul disco della macchina stessa | Pronto in pochi secondi qualunque sia la dimensione, disco aggiuntivo solo man mano che il fork cambia |
| **Ceph RBD** | Un'immagine su un cluster Ceph esterno | Lo stesso, e si può clonare un intero datastore in una volta con `rdc datastore fork` |

Entrambi i backend offrono lo stesso modello di repository, quindi i comandi `repo`, i backup e i fork si comportano in modo identico. Con Ceph, i tenant sono isolati tra loro all'interno del cluster Ceph. Ogni repository è cifrato con una propria chiave su entrambi i backend. Il volume Ceph sottostante non viene cifrato una seconda volta. Vedi [Configurazione della macchina](/it/docs/setup) per inizializzare ciascun backend e [Riferimento del server](/it/docs/server-reference) per i comandi del datastore.

## Repository Kubernetes

Una macchina può ospitare anche dei **cluster**. Il cluster è il contenitore, e un repo Kubernetes è un namespace al suo interno.

- Un cluster, compresi stato e dati, si clona e si migra come un'unica unità.
- Un repo Kubernetes è il namespace `<repo>` più i suoi volumi. I volumi persistenti di ogni repo si clonano indipendentemente da quelli degli altri.
- `KUBECONFIG` viene iniettato nello stesso modo in cui `DOCKER_HOST` lo è per i repository Docker.

`rdc cluster fork` clona un intero cluster, dati compresi, e `rdc cluster migrate` lo sposta su un'altra macchina sullo stesso storage Ceph con un breve cutover. Vedi [Kubernetes](/it/docs/kubernetes) per il modello, i comandi e i tempi di cutover misurati.

## Correlati

- [Architettura](/it/docs/architecture)
- [Configurazione della macchina](/it/docs/setup)
- [Kubernetes](/it/docs/kubernetes)
