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
sourceHash: "30fa7424a082c210"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes

Un cluster Kubernetes segue lo stesso modello di un repository Docker. Un cluster è un insieme con nome di macchine, un repository è un namespace al suo interno, e i fork copiano i dati all'istante. Un cluster in esecuzione, dati compresi, può essere clonato, o spostato su un'altra macchina sullo stesso storage Ceph con un breve cutover. Sulla destinazione i carichi di lavoro si riavviano, quindi si tratta di un cutover misurato e non di zero downtime. Lo spostamento verso un cluster su un altro storage Ceph è sperimentale: il comando lo supporta, ma non è stato dimostrato dall'inizio alla fine.

Il cluster esegue [k3s](https://k3s.io/), installato e gestito da Rediacc.

## Concetti

| Concetto | Repository Docker | Repository Kubernetes |
|---|---|---|
| Ambiente di esecuzione | Daemon Docker isolato | Namespace in un cluster |
| Variabile d'ambiente | `DOCKER_HOST` | `KUBECONFIG` |
| Wrapper di deploy | `renet compose` | `renet kube` |
| Fork | Copia del repository | Copia del namespace e dei suoi volumi |
| Copia dell'intero ambiente | Non applicabile | `rdc cluster fork`, `rdc cluster migrate` |

Ogni nodo del cluster è registrato come normale macchina chiamata `<cluster>-<pool>-<n>`. Ai nodi si applicano senza modifiche i comandi di stato, terminale e backup.

## Creare un repository in un cluster

La destinazione del repository decide il suo ambiente di esecuzione. Non esiste alcun flag di tipo.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

La maggior parte dei comandi dei repository accetta un repository Kubernetes e ne risolve da sé la collocazione: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` e gli altri. Per usare `kubectl` direttamente:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Supportare entrambi gli ambienti in un Rediaccfile

Spostare un repository tra Docker e Kubernetes si basa su una convenzione, non sulla conversione dei manifest. Un repository che offre entrambi i percorsi in `up()` e `down()` si sposta liberamente in entrambe le direzioni. `KUBECONFIG` è impostata su una destinazione cluster e `DOCKER_HOST` su una destinazione macchina.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

Un repository privo dell'ambiente di esecuzione della destinazione viene rifiutato dopo il trasferimento dei dati, con un messaggio che indica il percorso mancante. Nulla viene danneggiato.

## Creare il fork di un repository

```bash
rdc repo fork shop --tag joseph
```

Questo crea il namespace `shop-joseph` nello stesso cluster, copia ogni volume e distribuisce i carichi di lavoro. L'URL del fork è attivo subito sotto il certificato wildcard del genitore. Un fork copia sempre i dati e richiede pochi secondi, qualunque sia la dimensione dei dati. Per gli URL vedi [Networking](/it/docs/networking).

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
