---
title: "Datastore"
description: "Dimensiona, fai crescere e scegli un backend per il pool di storage che contiene i repository cifrati."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: it
sourceHash: "8b5c69a747065ee2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Datastore

Un datastore è il pool di storage di una macchina che contiene i suoi repository cifrati. `rdc machine setup` crea per impostazione predefinita un datastore locale, sul disco del server stesso. Questo backend si adatta a quasi ogni distribuzione su una sola macchina e non richiede nulla oltre al server.

## Dimensionare il datastore

`--datastore-size` in `rdc machine setup` accetta una percentuale del disco disponibile (`95%`, il valore predefinito) oppure una dimensione assoluta come `50G` o `1T`. Ogni repository si dimensiona a parte al momento di `repo create` e può crescere mentre è in esecuzione, quindi sovradimensionare non serve.

Controlla lo spazio libero su una macchina:

```bash
rdc machine status server-1 --system
```

## Far crescere un datastore

Ridimensiona online, indicando il datastore che `rdc datastore list` stampa:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Ogni volume di repository dentro il datastore si ingrandisce a parte con `rdc repo expand` (in esecuzione) o `rdc repo resize` (fermo).

## Usare Ceph per lo storage condiviso

Per uno storage condiviso o scalabile in orizzontale, crea invece il datastore su un cluster Ceph esterno. Il datastore risiede su un'immagine a blocchi Ceph (RBD), può spostarsi tra macchine, e i fork al suo interno sono veloci quanto su un datastore locale.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opzione | Descrizione |
|--------|-------------|
| `--backend <type>` | `local` (basato su file, resta sulla macchina) oppure `rbd` (Ceph, spostabile tra macchine) |
| `--pool <name>` | Pool Ceph, `rbd` per impostazione predefinita |
| `--image <name>` | Nome dell'immagine RBD, per impostazione predefinita il nome del datastore |
| `--cluster <name>` | Associa il datastore a un cluster Kubernetes; contiene allora solo repository Kubernetes |

La configurazione memorizza solo i nomi del pool e dell'immagine. Ogni keyring Ceph resta sulle macchine.

## Creare un repository su un datastore con nome

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Spostare o ritirare un datastore

| Attività | Comando |
|------|---------|
| Mostrare lo stato | `rdc datastore status <datastore>` |
| Collegare a un'altra macchina | `rdc datastore attach <datastore> --to <machine>` |
| Scollegare dalla sua macchina | `rdc datastore detach <datastore>` |
| Clonare un datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Eliminare | `rdc datastore delete <datastore>` |

## Correlati

- [Configurazione della macchina](/it/docs/setup) per l'avvio in tre comandi
- [Architettura](/it/docs/architecture) per il confronto tra i due backend
- [Kubernetes](/it/docs/kubernetes) per cluster e volumi persistenti
- [Repository](/it/docs/repositories) per creare e ridimensionare i repository
