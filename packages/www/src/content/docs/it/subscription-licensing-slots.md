---
title: "Slot delle macchine e cluster"
description: "Come le licenze flottanti rivendicano e rilasciano gli slot delle macchine, quante macchine diverse copre una licenza in un mese, in cosa l'emissione differisce dal rinnovo e come vengono misurati i cluster."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: it
sourceHash: "dcc886e5a8c9e94f"
sourceCommit: "43462924e7e06e84093c7bae1192bfc215e0ed55"
---

# Slot delle macchine e cluster

Ogni licenza flottante copre una macchina alla volta. Il server account tiene traccia di quali macchine detengono uno slot e rifiuta di aggiungere capacità oltre l'abbonamento. Il numero di licenze per piano è nella [pagina dei prezzi](/it/pricing).

## Come viene detenuto uno slot

Una macchina detiene uno slot mentre crea, copia, sposta o ripristina un server, o rinnova la licenza di un server in esecuzione, e per le 5 ore successive. Ognuna di queste operazioni fa ripartire le 5 ore, dopodiché lo slot si rilascia da solo. Un aggiornamento della licenza che non cambia nulla, perché ogni licenza sulla macchina è ancora valida, non detiene alcuno slot. Al di fuori di quei momenti un server in esecuzione non detiene alcuno slot, e continua a funzionare in ogni caso. Un solo slot può quindi servire più macchine in un mese, una alla volta, entro il limite mensile descritto più sotto.

Il tetto deriva dall'abbonamento, quindi un numero negoziato ha effetto non appena viene impostato. Il piano Gratuito ha 1 slot, Professional, gratuito se hai i requisiti, ne ha 3, e un piano a pagamento ha uno slot per ogni licenza flottante.

### Macchine diverse in un mese

Dal 17 gennaio 2027, quando entra in vigore la versione 2026-12-18 dei Termini di servizio, ogni licenza copre fino a 5 macchine diverse in un mese solare (UTC), una alla volta. Su un piano fornito senza costi il valore è 3 per slot di macchina: 3 macchine al mese sul piano Gratuito, 9 su Professional senza costi e 3 finché Professional senza costi funziona con limiti provvisori. I valori sono condivisi sull'intero abbonamento e un Modulo d'Ordine può fissare un valore diverso.

- Viene rifiutata solo la concessione della licenza a una macchina non ancora conteggiata in quel mese. Rinnovi, backup e lavoro su una macchina già conteggiata in quel mese non vengono mai rifiutati.
- Un server spostato su nuovo hardware entro i 40 giorni di tolleranza di [Spostare una VM](/it/docs/subscription-licensing-operations#moving-a-vm) conta come la stessa macchina.

## L'emissione blocca, il rinnovo no

- **L'emissione di una nuova licenza si ferma al tetto.** Con ogni slot occupato, creare, copiare, spostare o ripristinare un server su una macchina che non detiene alcuno slot fallisce con `MAX_MACHINES_REACHED` e non viene creato nulla. Torna a funzionare appena uno slot si libera o vengono aggiunte licenze.
- **Su un piano a pagamento, il rinnovo di una licenza esistente non si ferma mai.** Una macchina che rinnova mentre ogni slot è occupato continua a funzionare, sia che la macchina si rinnovi da sola sia che `rdc` la rinnovi per lei, e il suo slot viene segnalato come oltre il limite. La segnalazione compare nel portale in Settings > Usage > Machine slots e in `rdc plan status`, e scompare quando la macchina rientra nel limite. I backup continuano.
- **Su un piano fornito senza costi, un rinnovo oltre il limite viene rifiutato** con `RENEWAL_OVER_MACHINE_LIMIT`, tranne nei 30 giorni successivi alla fine di un piano a pagamento. La licenza installata resta al suo posto, e la macchina continua a funzionare con essa finché non scade definitivamente.

Su un piano a pagamento, una macchina che rinnova una licenza che già detiene non è nuova capacità, e rifiutarla fermerebbe i backup su un'infrastruttura già pagata.

## Emissioni mensili di licenze di repository

La pagina di utilizzo del portale e `rdc plan status -m <machine>` mostrano il conteggio del mese di calendario corrente (UTC). Il conteggio comprende le prime emissioni e gli aggiornamenti che restituiscono una licenza firmata di nuovo. Non vengono contati i tentativi falliti e le voci di batch invariate.

## Cluster

Il clustering fa parte di un accordo Enterprise, con un partner certificato nel tuo Paese o direttamente con Rediacc. Non è un'opzione self-service.

1. **Un nodo è una macchina.** Un cluster non ha un'identità di licenza. Ogni nodo conta come una macchina autonoma.
2. **Nessun pooling.** Un nodo rivendica il proprio slot la prima volta che vi viene collocato un repository, con la stessa conservazione di 5 ore.
3. **Costruire è gratuito, collocare misura.** Creare il cluster, unire i nodi e avviare il piano di controllo non usano slot. La misurazione parte quando un repository arriva su un nodo.
4. **Il fork di un cluster misura di nuovo.** Ogni repository di un cluster clonato ottiene la propria licenza al primo utilizzo. Migrare un repository tra macchine ne conserva la licenza.
5. **Il rinnovo resta morbido.** Un cluster cresciuto oltre il proprio numero continua a funzionare e riporta i nodi oltre il limite. Aggiungere un nodo si ferma comunque al tetto.

Il numero di attivazioni per i cluster si concorda nell'ordine. Vedi [Contatti](/it/contact) per avviare quella conversazione.

## Correlati

- [Abbonamento e licenze](/it/docs/subscription-licensing)
- [Rinnovo della licenza sulle macchine](/it/docs/subscription-licensing-renewal)
