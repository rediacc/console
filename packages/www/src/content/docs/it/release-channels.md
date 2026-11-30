---
title: "Canali di Rilascio"
description: "Differenze tra Edge e Stable, e perché scegliere l'uno o l'altro canale."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: it
sourceHash: "1f34b526fc38ad13"
sourceCommit: "f234573499da7213e9e04b6629ec748a7a593753"
---

Rediacc distribuisce gli aggiornamenti della CLI attraverso due canali: **Stable** ed **Edge**. Entrambi si collegano allo stesso prodotto, quindi account, piano e limiti sono identici su ciascuno. I canali differiscono solo per la rapidità con cui una versione ti raggiunge.

## Canale Stable

Stable è il predefinito. Una versione lo raggiunge solo dopo essere rimasta su Edge per 7 giorni senza problemi segnalati.

- Consigliato quando si preferisce una cadenza di aggiornamento conservativa
- Distribuito dopo 7 giorni di test su Edge
- Gli hotfix possono essere distribuiti direttamente quando critico

## Canale Edge

Edge riceve ogni modifica nel momento in cui viene mergiata nel ramo main. È la versione live del software, distribuita continuamente.

- Rilasciato ad ogni merge nel main
- Stessi account, piani e limiti di Stable
- Ideale per provare in anticipo le novità

## Un prodotto, due canali

Il tuo account risiede nella tua regione dei dati, su `eu.rediacc.cloud`, `us.rediacc.cloud` o `asia.rediacc.cloud`, qualunque canale tu usi. Cambiare canale non tocca il tuo account, i tuoi dati né il tuo abbonamento. Per le regioni, vedi [Regioni dei Dati](/it/docs/data-regions).

## Confronto

| | Stable | Edge |
|---|---|---|
| **Cadenza di distribuzione** | Dopo maturazione di 7 giorni | Ad ogni merge nel main |
| **Stabilità** | Testato per 7 giorni | Produzione, distribuito continuamente |
| **Piani e limiti** | Uguali | Uguali |
| **Account e dati** | Condivisi | Condivisi |
| **Ideale per** | Produzione, carichi di lavoro a pagamento | Accesso anticipato, valutazione |

## Come Funzionano le Promozioni

1. Ogni merge nel ramo main viene distribuito su Edge immediatamente.
2. Dopo 7 giorni senza problemi, Edge viene promosso automaticamente a Stable.
3. Gli hotfix critici possono essere distribuiti su entrambi i canali simultaneamente.

Quindi Stable è al massimo 7 giorni indietro rispetto a Edge. La finestra di maturazione intercetta le regressioni su Edge prima che raggiungano mai Stable.

## Quale Canale Scegliere?

**Scegli Stable se:**
- Preferisci una cadenza di aggiornamento conservativa con una finestra di maturazione di 7 giorni
- Preferisci la massima affidabilità rispetto alle ultime funzionalità

**Scegli Edge se:**
- Vuoi provare le nuove funzionalità in anticipo
- Stai valutando la piattaforma
- Sei a tuo agio con codice più recente e meno testato

## Installazione

Vedi [Installation](/it/docs/installation) per i comandi di installazione, la configurazione del gestore di pacchetti e i tag Docker per ciascun canale.

## Gestione del Canale CLI

La CLI usa il canale che hai configurato all'installazione. Per cambiare:

```bash
rdc update --channel edge      # Passa a Edge
rdc update --channel stable    # Passa a Stable
```

## Politica delle versioni

La pagina Version Policy, su **/account/admin/version-policy**, è destinata all'amministratore root di un deployment. Imposta le versioni client più vecchie che il servizio accetta, così un deployment può ritirare un rilascio senza attendere l'aggiornamento di ogni installazione. Ogni tipo di client (CLI, desktop e web) ha una propria riga.

Azioni principali:

- **Add policy** crea la riga per un tipo di client che non ne ha una.
- **Edit** imposta la **Min Version**, sotto la quale il servizio rifiuta il client, e la **Warn Version**, sotto la quale al client viene chiesto di aggiornarsi.
- **Save** registra la modifica con l'ora e l'amministratore che l'ha eseguita.
