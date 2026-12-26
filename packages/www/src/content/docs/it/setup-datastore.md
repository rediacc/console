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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Un datastore locale aggiuntivo, cioè uno di quelli che `rdc datastore list` stampa, si ridimensiona offline. Ferma i suoi repository, scollegalo, ridimensionalo e collegalo di nuovo:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Se un ridimensionamento viene interrotto, esegui di nuovo lo stesso comando. Completa ciò che era rimasto.

Un datastore su Ceph può solo crescere, e cresce mentre è collegato. Esegui questo sulla macchina che lo tiene:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Il datastore creato da `rdc machine setup` non è in quell'elenco. Espandilo mentre è in uso, sulla macchina stessa:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Rilevarlo da una macchina che non c'è più | `rdc datastore attach <datastore> --to <machine> --force` |
| Scollegare dalla sua macchina | `rdc datastore detach <datastore>` |
| Clonare un datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Eliminare | `rdc datastore delete <datastore>` |

Un datastore su Ceph appartiene a una sola macchina alla volta. `--force` esclude la vecchia macchina che, quando torna, non tocca più il datastore. Per questo serve una versione attuale su ogni macchina che usa il datastore: aggiorna ciascuna con `rdc machine setup <machine>` e riavviala una volta. Una versione precedente non sa di chi è il datastore e può montarlo una seconda volta, il che distrugge i dati. Inoltre usa una sola connessione Ceph per tutti i suoi datastore, quindi escluderla da uno ferma anche gli altri.

Quando nessuna macchina è registrata come proprietaria, può darsi che l'ultima a usare il datastore sia stata una versione precedente, e `--force` da solo viene rifiutato. Aggiungi `--old-machine-is-gone` solo quando quella macchina resta spenta o non avvierà mai più la sua vecchia versione. Non puoi rilevare un fork da una macchina che non c'è più: crea un nuovo fork del suo genitore.

La chiave Ceph di ogni macchina richiede i permessi `mon 'profile rbd'` e `osd 'profile rbd pool=<pool>'`. Con una chiave più ristretta un datastore resta scollegato dopo un riavvio, e `--force` viene rifiutato.

## Correlati

- [Configurazione della macchina](/it/docs/setup) per l'avvio in tre comandi
- [Architettura](/it/docs/architecture) per il confronto tra i due backend
- [Kubernetes](/it/docs/kubernetes) per cluster e volumi persistenti
- [Repository](/it/docs/repositories) per creare e ridimensionare i repository
