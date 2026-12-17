---
title: "Slot delle macchine e cluster"
description: "Come le licenze flottanti rivendicano e rilasciano gli slot delle macchine, in cosa l'emissione differisce dal rinnovo e come vengono misurati i cluster."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: it
sourceHash: "3d270cd7686f5ccc"
sourceCommit: "e3fe4aeea5dfda6e29051ba8458d1b52ad4ac872"
---

# Slot delle macchine e cluster

Ogni licenza flottante copre una macchina. Il server account tiene traccia di quali macchine detengono uno slot e rifiuta di aggiungere capacità oltre l'abbonamento. Il numero di licenze per piano è nella [pagina dei prezzi](/it/pricing).

## Come viene detenuto uno slot

Una macchina detiene uno slot mentre crea, copia, sposta o ripristina un server, o rinnova la licenza di un server in esecuzione, e per le 5 ore successive. Ognuna di queste operazioni fa ripartire le 5 ore, dopodiché lo slot si rilascia da solo. Al di fuori di quei momenti un server in esecuzione non detiene alcuno slot, e continua a funzionare in ogni caso. Un solo slot può quindi coprire più macchine nell'arco di un mese, purché non siano tutte attive contemporaneamente.

Il tetto deriva dall'abbonamento, quindi un numero negoziato ha effetto non appena viene impostato. Il piano Gratuito ha 1 slot, Professional, gratuito se hai i requisiti, ne ha 3, e un piano a pagamento ha uno slot per ogni licenza flottante.

## L'emissione blocca, il rinnovo no

- **L'emissione di una nuova licenza si ferma al tetto.** Con ogni slot occupato, la richiesta fallisce con `MAX_MACHINES_REACHED` e non viene creato nulla.
- **Il rinnovo di una licenza esistente non si ferma mai.** Una macchina che rinnova mentre ogni slot è occupato continua a funzionare, e il suo slot viene segnalato come oltre il limite. La segnalazione compare nel portale in Settings > Usage > Machine slots e in `rdc plan status`, e scompare quando la macchina rientra nel limite.

Una macchina che rinnova una licenza che già detiene non è nuova capacità, e rifiutarla fermerebbe i backup su un'infrastruttura già pagata.

## Emissioni mensili di licenze di repository

La pagina di utilizzo del portale e `rdc plan status -m <machine>` mostrano il conteggio del mese di calendario corrente (UTC). Il conteggio comprende le prime emissioni e gli aggiornamenti che restituiscono una licenza firmata di nuovo. Non vengono contati i tentativi falliti e le voci di batch invariate.

## Cluster

Il clustering viene venduto tramite partner come parte di un accordo Enterprise. Non è un'opzione self-service.

1. **Un nodo è una macchina.** Un cluster non ha un'identità di licenza. Ogni nodo conta come una macchina autonoma.
2. **Nessun pooling.** Un nodo rivendica il proprio slot la prima volta che vi viene collocato un repository, con la stessa conservazione di 5 ore.
3. **Costruire è gratuito, collocare misura.** Creare il cluster, unire i nodi e avviare il piano di controllo non usano slot. La misurazione parte quando un repository arriva su un nodo.
4. **Il fork di un cluster misura di nuovo.** Ogni repository di un cluster clonato ottiene la propria licenza al primo utilizzo. Migrare un repository tra macchine ne conserva la licenza.
5. **Il rinnovo resta morbido.** Un cluster cresciuto oltre il proprio numero continua a funzionare e riporta i nodi oltre il limite. Aggiungere un nodo si ferma comunque al tetto.

Il numero di attivazioni per i cluster si concorda nell'ordine. Vedi [Contatti](/it/contact) per avviare quella conversazione.

## Correlati

- [Abbonamento e licenze](/it/docs/subscription-licensing)
- [Rinnovo della licenza sulle macchine](/it/docs/subscription-licensing-renewal)
