---
title: "Fai il fork di un cluster Kubernetes in esecuzione, dati inclusi"
description: "Copia un intero cluster Kubernetes in esecuzione, con i suoi dati, per una prova generale, oppure spostalo su un'altra macchina con un cutover breve. Dentro trovi i numeri misurati."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: it
audience: "Team di piattaforma che eseguono app con stato su Kubernetes e hanno bisogno di copie di test realistiche o di un modo per spostare i cluster"
readerProblem: "Testare un aggiornamento o spostare un cluster significa ricostruirlo dai backup: servono ore e i dati live restano comunque fuori."
benefit: "Una copia completa del cluster in esecuzione, dati inclusi, in circa 85 secondi su un solo nodo, mentre l'originale continua a servire."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "c2625d2748bf8021"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> Aggiornato il 2026-12-13: numeri rimisurati sull'architettura attuale.

> **In breve.** I team di piattaforma che eseguono app con stato su Kubernetes raramente hanno a disposizione una copia realistica della produzione su cui fare test, e spostare un cluster di solito significa un lungo fermo seguito da un ripristino. Rediacc fa il fork di un intero cluster in esecuzione, dati inclusi, in circa 85 secondi su un solo nodo, e nel nostro laboratorio di test l'originale ha risposto a 4941 controlli di salute su 4943 (99,96%) mentre veniva copiato.

## Il problema

Un aggiornamento di Kubernetes, un cambio dello storage o un deploy rischioso meritano una prova generale sul sistema vero. Nella pratica la prova si fa su un cluster di staging che nel tempo si è allontanato dalla produzione: dati diversi, volumi diversi, la configurazione del trimestre scorso. Costruire una copia fedele dai backup richiede ore, e quando la copia è pronta è già superata.

Spostare un cluster su un'altra macchina ha la stessa forma. La strada abituale è fare il backup, fermare tutto, ripristinare altrove e sperare di non aver dimenticato nulla.

## Cosa cambia

- **Una prova generale sul cluster vero.** Un solo comando crea un cluster separato con le stesse app, le stesse impostazioni e gli stessi dati dei volumi, e l'originale continua a funzionare.
- **Uno spostamento con un cutover breve e misurato.** I workload si fermano per poco e ripartono sulla destinazione, con i loro dati.
- **Lo stesso modello di una singola app.** Un'app Kubernetes è un namespace dentro il cluster e se ne fa il fork come per qualsiasi repository. Il cluster contiene i namespace; ogni namespace è un repository.

In una frase: Rediacc tratta i dischi dei nodi del cluster e ogni volume persistente come un unico insieme che può copiare o spostare. La [documentazione su Kubernetes](/it/docs/kubernetes) descrive il modello.

## Come si presenta

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine on the same Ceph storage
rdc cluster migrate prod --to server-2
```

Non è un nuovo Kubernetes. Rediacc esegue k3s per conto del team, oppure si collega a un cluster esistente con il suo kubeconfig, e i manifest restano invariati. Funziona sugli host KVM del team o su cloud come Linode con VLAN private, e i node pool tengono separati i nodi pesanti sullo storage da quelli pesanti sul calcolo, così ogni lato scala per conto suo.

## Prove

Misurato end to end nel nostro laboratorio di test KVM:

| Operazione | Risultato | Misurato |
|---|---|---|
| Fork dell'intero cluster, un solo nodo | Un cluster separato con una propria identità; l'originale continua a servire | ~85 s |
| Fork dell'intero cluster, più nodi | Lo stesso, distribuito sui nodi | da 125 a 161 s |
| Controlli di salute sull'originale durante il fork | Con risposta | 4941 su 4943 (99,96%) |
| Spostamento del cluster su un'altra macchina sullo stesso storage Ceph | Downtime secondo il conteggio dell'orchestratore | 21,6 s |
| Stesso spostamento, contato dall'inizio alla fine | Include il rilascio dei volumi sulla sorgente | da 53 a 56 s |

Il dato più lungo sullo spostamento è quello su cui basare la pianificazione.

Strumenti di backup come Velero e Kasten K10 fanno il backup di un cluster e lo ripristinano in un altro. `clusterctl move` di Cluster API sposta la definizione del cluster, non i suoi dati. Il mirroring RBD di Ceph copia i volumi su un secondo cluster per il disaster recovery, non sposta il cluster. Un fork del cluster lascia l'originale in esecuzione e porta con sé i dati.

## Limiti

- **Uno spostamento comporta downtime.** I workload ripartono sulla destinazione durante il cutover. Non è una migrazione live, e il downtime indicato sopra è reale.
- **Le copie sono crash-consistent.** Un fork o uno spostamento contiene lo stesso stato che si avrebbe dopo un'interruzione di corrente. I database si riprendono come dopo un'interruzione di corrente, quindi un'app che ha bisogno di uno spegnimento pulito va fermata prima, oppure deve scaricare su disco le sue scritture.
- **I numeri di laboratorio sono numeri di laboratorio.** Hardware e dimensioni di cluster diversi li cambieranno. Misura sulla tua attrezzatura prima di promettere una finestra a chiunque.
- **Uno spostamento resta su un unico storage Ceph.** Il dato di 21,6 s vale per uno spostamento tra macchine che lo condividono. Lo spostamento verso un cluster su un altro storage Ceph è sperimentale.

## Prossimo passo

La guida completa è nella [documentazione su Kubernetes](/it/docs/kubernetes). I team che usano già Rediacc possono aggiornare la CLI e cominciare con il fork di un namespace.
