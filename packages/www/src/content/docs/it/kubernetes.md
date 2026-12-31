---
title: "Kubernetes"
description: "Esegui Kubernetes con lo stesso modello di repository di Docker: un repository è un namespace, e un cluster in esecuzione può essere clonato o spostato insieme ai suoi dati."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: it
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Un cluster Kubernetes segue lo stesso modello di un repository Docker. Un cluster è un insieme con nome di macchine, un repository è un namespace al suo interno, e i fork copiano i dati all'istante. Un cluster in esecuzione, dati compresi, può essere clonato, o spostato su un'altra macchina sullo stesso storage Ceph con un breve cutover. Sulla destinazione i carichi di lavoro si riavviano, quindi si tratta di un cutover misurato e non di zero downtime. Lo spostamento verso un cluster su un altro storage Ceph è sperimentale: il comando lo supporta, ma non è stato dimostrato dall'inizio alla fine.

Il cluster esegue [k3s](https://k3s.io/), installato e gestito da Rediacc.

## Concetti

| Concetto | Repository Docker | Repository Kubernetes |
|---|---|---|
| Ambiente di esecuzione | Daemon Docker isolato | Namespace in un cluster |
| Variabile d'ambiente | `DOCKER_HOST` | `KUBECONFIG` |
| Distribuito con | `renet compose` nel Rediaccfile | I file in `manifests/`, applicati da `rdc repo up` |
| Fork | Copia del repository | Copia del namespace e dei suoi volumi |
| Copia dell'intero ambiente | Non applicabile | `rdc cluster fork`, `rdc cluster migrate` |

Ogni nodo del cluster è registrato come normale macchina chiamata `<cluster>-<pool>-<n>`. Ai nodi si applicano senza modifiche i comandi di stato e terminale. I backup verso uno storage coprono solo i repository Docker: i repository di un cluster non sono inclusi.

## Creare un repository in un cluster

La destinazione del repository decide il suo ambiente di esecuzione. Non esiste alcun flag di tipo.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

La maggior parte dei comandi dei repository accetta un repository Kubernetes e ne risolve da sé la collocazione: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` e gli altri. Per usare `kubectl` direttamente:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Distribuire su un cluster

`rdc repo up` applica ogni file della cartella `manifests/` del repository al suo namespace e poi esegue `up()` del Rediaccfile. Le sottocartelle non vengono lette. Il Rediaccfile non ha bisogno di alcun comando per i manifest:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` è impostata in entrambe le funzioni, `DOCKER_HOST` no. Un Rediaccfile che contiene `renet compose` viene rifiutato su un cluster, quindi un solo Rediaccfile non può servire sia una macchina sia un cluster. Rediacc non trasforma un file compose in manifest.

## Creare il fork di un repository

```bash
rdc repo fork orders --tag joseph
```

Questo crea il namespace `orders-joseph` nello stesso cluster, copia ogni volume e distribuisce i carichi di lavoro. Con un token Cloudflare, l'URL del fork è attivo subito sotto il certificato wildcard del genitore. Un fork copia sempre i dati e richiede pochi secondi, qualunque sia la dimensione dei dati. Per gli URL vedi [Networking](/it/docs/networking).

## Clonare o spostare un intero cluster

Le operazioni sull'intero cluster agiscono sull'intero ambiente con tutti i suoi repository:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

La copia è coerente in caso di crash, come un ciclo di spegnimento e riaccensione. Per impostazione predefinita un fork di cluster mantiene le scritture in un overlay temporaneo (`--writes local`). Passa `--writes ceph` per un clone durevole. La destinazione di un fork deve essere un cluster diverso, perché due cluster non possono condividere lo stesso host.

## Correlati

- [Cluster Kubernetes](/it/docs/kubernetes-clusters): dichiarazione, provisioning, scalabilità e snapshot
- [Piattaforma Kubernetes](/it/docs/kubernetes-platform): storage, distribuzione, registry e URL
- [Networking](/it/docs/networking)
- [Architettura](/it/docs/architecture)
