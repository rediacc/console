---
title: "Riferimento del server: storage"
description: "Backend del datastore su un server: BTRFS locale o Ceph RBD, come funzionano i fork su ciascuno e renet kube per i nodi di un cluster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: it
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Riferimento del server: storage

Un datastore contiene i repository di una macchina. È locale, cioè un filesystem BTRFS sul disco della macchina e il valore predefinito, oppure è supportato da un cluster Ceph esterno tramite un'immagine RBD. Il backend si sceglie quando il datastore viene inizializzato. Su entrambi i backend i comandi dei repository si comportano allo stesso modo. Per la panoramica dei comandi, vedi [Riferimento del server: comandi](/it/docs/server-reference-commands).

## Inizializzare un datastore

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## Come differiscono i fork

- **Locale:** un fork è un reflink BTRFS dell'immagine del repository.
- **Ceph:** un fork è uno snapshot RBD, protetto e clonato. Se ne crea uno a livello di datastore con `renet datastore fork --parent {image} --tag {tag}`.

Entrambi sono copy-on-write e a tempo costante a prescindere dalla dimensione dei dati. Vedi [Architettura](/it/docs/architecture) per il modello.

Sul backend Ceph non c'è un livello di cifratura per immagine, quindi la memoria dei nodi segue la regolazione dei daemon Ceph. Un secondo client può mappare la stessa immagine in sola lettura con un overlay copy-on-write locale, adatto a una scalabilità orizzontale con prevalenza di letture.

## Pacchetti Ceph su openSUSE Leap

Su openSUSE Leap 16.0, `renet ceph install` installa una build fissata di `ceph-common` e `cephadm` dal repository OBS upstream. OBS conserva solo la propria build più recente, quindi quella fissata scompare quando OBS ricostruisce. Per installare da una copia, metti un URL nella prima riga di `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Il mirror deve servire il repository OBS non modificato, perché i controlli di firma restano attivi. Un repository rifirmato viene rifiutato. La variabile d'ambiente `REDIACC_CEPH_ZYPPER_MIRROR` ha la precedenza sul file, e un valore non valido viene ignorato con una riga di log.

## Nodi del cluster

Su un nodo del cluster, `renet kube` è la controparte di `renet compose`. Imposta `KUBECONFIG` e applica manifest o chart Helm dall'`up()` di un Rediaccfile:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

Il flusso di lavoro dell'utente è in [Kubernetes](/it/docs/kubernetes), guidato da `rdc cluster` e dai comandi dei repository.

## Correlati

- [Riferimento del server](/it/docs/server-reference)
- [Piattaforma Kubernetes](/it/docs/kubernetes-platform)
- [Configurazione della macchina](/it/docs/setup)
