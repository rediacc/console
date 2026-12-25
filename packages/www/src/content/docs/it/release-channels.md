---
title: "Canali di rilascio"
description: "In cosa Edge e Stable differiscono, e quale canale usare."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: it
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc distribuisce gli aggiornamenti della CLI attraverso due canali, **Stable** ed **Edge**. Entrambi si collegano allo stesso prodotto, quindi account, piano e limiti sono identici su ciascuno. Cambia solo la rapidità con cui una release raggiunge un'installazione.

## Confrontare i canali

| | Stable | Edge |
|---|---|---|
| **Cadenza di distribuzione** | Dopo 7 giorni di soak su Edge | A ogni merge su main |
| **Ideale per** | Produzione e carichi a pagamento | Accesso anticipato e valutazione |
| **Compromesso** | Le funzionalità più recenti arrivano fino a 7 giorni dopo | Codice più recente e meno testato |
| **Piani, limiti, account e dati** | Uguali | Uguali |

Edge è il canale predefinito: gli script di installazione e `rdc update` lo usano a meno che non sia scelto un canale o ne sia già memorizzato uno nella configurazione. Produzione e carichi a pagamento selezionano Stable. Gli hotfix critici possono essere rilasciati su Stable senza attendere il soak.

## Come funziona la promozione

1. Ogni merge su main viene rilasciato subito su Edge.
2. Dopo 7 giorni su Edge, la release viene promossa a Stable.
3. Un hotfix critico può andare su entrambi i canali contemporaneamente.

Stable segue quindi Edge con al massimo 7 giorni di ritardo, e il soak intercetta le regressioni prima che lo raggiungano.

## Un prodotto, due canali

Un account vive nella propria regione dei dati (`eu.rediacc.cloud`, `us.rediacc.cloud` o `asia.rediacc.cloud`) qualunque canale sia in uso. Cambiare canale non tocca mai l'account, i suoi dati o il suo abbonamento. Vedi [Regioni dei dati](/it/docs/data-regions).

## Cambiare canale

La CLI usa il canale scelto all'installazione. Per i comandi di installazione, la configurazione dei gestori di pacchetti e i tag Docker per canale vedi [Installazione](/it/docs/installation). Per cambiare canale a una CLI già installata:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Policy sulle versioni

L'amministratore root di una distribuzione imposta su **/account/admin/version-policy** le versioni client più vecchie che il servizio accetta, così una release può essere ritirata senza attendere che ogni installazione si aggiorni. Ogni tipo di client (CLI, desktop e web) ha una propria riga.

1. **Aggiungi** con il nome del tipo di client, accanto a **Aggiungi policy per:**, apre una nuova riga per un tipo di client che non ne ha.
2. **Edit** imposta la **Min Version**, sotto la quale il servizio rifiuta il client, e la **Warn Version**, sotto la quale al client viene chiesto di aggiornarsi.
3. **Salva**, oppure **Aggiungi** in una riga nuova, registra la modifica con l'ora e l'amministratore che l'ha fatta.

## Correlati

- [Installazione](/it/docs/installation)
- [Regioni dei dati](/it/docs/data-regions)
