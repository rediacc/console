---
title: "Fai il fork di un cluster Kubernetes in esecuzione in 46 secondi"
description: "Rediacc ora esegue il fork o sposta un intero cluster Kubernetes in esecuzione, dati inclusi, su un'altra macchina o in un altro datacenter, con un breve cutover. I numeri misurati sono nell'articolo."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: it
sourceHash: "938672617cc75eef"
sourceCommit: c8a8908f7412252e302fe5280980c35d5cae82da
translatedFrom: en
---

> **In breve.** Rediacc ora può fare il fork o spostare un intero cluster Kubernetes in esecuzione, dati inclusi, su un'altra macchina o in un altro datacenter. Nel nostro laboratorio di test KVM, il fork di un cluster a 2 nodi ha richiesto circa 46 secondi. Una migrazione tra macchine ha avuto un cutover di circa 16 secondi. Non è zero downtime e non lo chiameremo così. È un cutover breve e misurato. Nessun altro offre questa possibilità.

## La storia del file unico, finora

Rediacc ha sempre avuto un trucco di fondo. L'intero sistema vive in un solo file: app, database e impostazioni insieme. Si copia il file e si ha un secondo sistema. Si sposta il file e il sistema si sposta con lui.

Fino a oggi, questa storia si fermava a una sola macchina. Un repository era un deployment Docker su un singolo host. Portabilità verticale, se vogliamo.

## Cosa è stato rilasciato

Oggi la stessa storia funziona un livello più in alto. Rediacc ora può gestire un cluster come un insieme di file: le immagini dei nodi più ogni volume persistente. Questo significa che l'intero cluster in esecuzione può essere forkato o spostato, come è sempre stato possibile con un singolo repository.

Il modello mentale non cambia. Un'app Kubernetes è semplicemente un namespace dentro il cluster. Se ne fa il fork come per qualsiasi repository. Il cluster è il contenitore, il namespace è il repository.

## Il piatto forte: fork o spostamento dell'intero cluster

```bash
# Clona un intero cluster, compresi i dati dei suoi repository, in un nuovo cluster
rdc cluster fork prod --to spare --tag staging

# Sposta un intero cluster, compresi i dati dei suoi repository, su un'altra macchina o in un altro datacenter
rdc cluster migrate prod --to spare
```

I numeri onesti, misurati end to end nel laboratorio KVM:

| Operazione | Cosa fa | Misurato |
|---|---|---|
| Fork di namespace | Clona sul posto il namespace di un repository e i suoi PV | ~1-5 s |
| Fork di una singola immagine RBD | Clone copy-on-write di un PV su Ceph | ~5 s |
| Fork di un intero cluster a 2 nodi | Drain, reflink del control plane e dell'agent, riscrittura dell'identità con i nuovi IP, genitore intatto | ~46 s |
| Migrazione di cluster tra macchine | Pre-copia a caldo più cutover con arresto e riavvio | ~16 s di cutover |

Il fork lascia il genitore in esecuzione e intatto. La migrazione pre-copia mentre il cluster continua a servire, poi si ferma, invia il delta finale e riparte sulla destinazione. Il cutover sono quei 16 secondi.

## Perché nessun altro lo offre

Abbiamo verificato prima di fare questa affermazione.

- Velero e Kasten K10 fanno il backup di un cluster e lo ripristinano altrove. È fermare e ripristinare. Ottimi strumenti, lavoro diverso.
- `clusterctl move` di Cluster API sposta la definizione del cluster. Si sposta la forma, non i dati.
- Il mirroring RBD di Ceph replica i volumi su un secondo cluster in modo asincrono. È disaster recovery per i dati, non uno spostamento del cluster.

Nessuno di questi fa il fork di un cluster in esecuzione con i suoi dati. È il vuoto che questa versione colma.

## Tieni il tuo Kubernetes

Questo non è un nuovo Kubernetes. Rediacc esegue k3s per te, oppure si collega a un cluster che hai già con il tuo kubeconfig. I volumi viaggiano su ceph-csi RBD. I tuoi manifest restano tuoi.

Il provisioning è indipendente dal provider. Gira sui tuoi host KVM o su cloud come Linode con VLAN private. I node pool separano i nodi Ceph, pesanti sul disco, dai nodi Kubernetes, pesanti sulla CPU, così ogni lato scala secondo le proprie esigenze.

## I vincoli, detti con chiarezza

Tre cose vanno messe a verbale.

Durante il cutover di una migrazione i carichi di lavoro si riavviano sulla destinazione. Non è una live migration e non la vendiamo come tale.

La consistenza predefinita è crash-consistent: la stessa semantica di un'interruzione di corrente. Sono disponibili copie application-consistent quando i filesystem del carico vengono congelati durante la copia.

I numeri qui sopra vengono dal nostro laboratorio KVM su un cluster a 2 nodi. Il tuo hardware e la dimensione del cluster li cambieranno. L'impostazione regge perché le copie sono copy-on-write, ma misura sul tuo hardware prima di promettere qualcosa al tuo team.

## Provalo

La guida completa, con il modello a oggetti e il layout dello storage, è nella [documentazione Kubernetes](/it/docs/kubernetes). Se usi già Rediacc, aggiorna la CLI e parti da un fork di namespace. Richiede pochi secondi ed è la stessa logica a ogni livello.
