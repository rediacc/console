---
title: "Riferimento del server: storage"
description: "Backend del datastore su un server: disco locale o Ceph, quanto costano i fork su ciascuno e il comando di deploy per i nodi di un cluster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: it
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Riferimento del server: storage

Un datastore contiene i repository di una macchina. È locale, sul disco della macchina stessa e il valore predefinito, oppure è supportato da un cluster Ceph esterno. Il backend si sceglie quando il datastore viene creato. Su entrambi i backend i comandi dei repository si comportano allo stesso modo. Per la panoramica dei comandi, vedi [Riferimento del server: comandi](/it/docs/server-reference-commands).

## Inizializzare un datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Le opzioni e i comandi per spostare e ritirare un datastore sono in [Configurazione della macchina: datastore](/it/docs/setup-datastore).

## Come differiscono i fork

- **Locale:** ogni repository si clona per conto suo con `rdc repo fork`.
- **Ceph:** i repository si clonano allo stesso modo, e si può anche clonare un intero datastore in una volta con `rdc datastore fork {datastore} --tag {tag}`.

Su entrambi, un fork condivide con l'origine i dati non modificati, quindi è pronto in pochi secondi qualunque sia la dimensione e occupa disco aggiuntivo solo man mano che cambia. Vedi [Architettura](/it/docs/architecture) per il modello.

Su entrambi i backend ogni repository è cifrato con una propria chiave. Il volume Ceph sottostante non viene cifrato una seconda volta. Sul backend Ceph la memoria dei nodi segue la regolazione propria del cluster Ceph. Una seconda macchina può collegare lo stesso datastore in sola lettura, il che è adatto a una scalabilità orizzontale con prevalenza di letture.

## Pacchetti Ceph su openSUSE Leap

Su openSUSE Leap 16.0, Rediacc installa una build fissata di `ceph-common` e `cephadm` dal repository OBS upstream. OBS conserva solo la propria build più recente, quindi quella fissata scompare quando OBS ricostruisce. Per installare da una copia, metti un URL nella prima riga di `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Il mirror deve servire il repository OBS non modificato, perché i controlli di firma restano attivi. Un repository rifirmato viene rifiutato. La variabile d'ambiente `REDIACC_CEPH_ZYPPER_MIRROR` ha la precedenza sul file, e un valore non valido viene ignorato con una riga di log.

## Nodi del cluster

Su un nodo del cluster non si deve digitare nulla. `rdc repo up` applica i file della cartella `manifests/` del repository al suo namespace. Per usare `kubectl`, eseguilo sulla workstation con il kubeconfig del cluster:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Il flusso di lavoro dell'utente è in [Kubernetes](/it/docs/kubernetes), guidato da `rdc cluster` e dai comandi dei repository.

## Correlati

- [Riferimento del server](/it/docs/server-reference)
- [Piattaforma Kubernetes](/it/docs/kubernetes-platform)
- [Configurazione della macchina](/it/docs/setup)
