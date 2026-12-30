---
title: Inventario del portale
description: "Vedi a colpo d'occhio se ogni server è in salute: una scheda di stato per macchina, e l’uso di archiviazione backup, macchine e crediti IA."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: it
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventario del portale

L'inventario è la home del portale, all'indirizzo **/account/dashboard**. Risponde a colpo d'occhio a due domande: quanta parte del piano è in uso e se ogni macchina è in salute.

## Barra di utilizzo

La barra sopra le schede contiene tre riquadri, in quest'ordine:

- **Archiviazione backup** mostra lo spazio di backup ospitato usato rispetto alla quota del piano. Quando le macchine segnalano backup non riusciti nelle ultime 24 ore, il riquadro aggiunge il conteggio e quante macchine hanno risposto.
- **Macchine** mostra le macchine che contano rispetto al numero coperto dal piano, e quante sono nuove. Una nuova macchina conta dopo 7 giorni.
- **Crediti IA** mostra i crediti rimasti, oppure `Con il tuo provider` quando l'organizzazione usa un proprio provider di modelli.

Ogni riquadro si compila man mano che arriva la sua risposta, quindi una risposta lenta non blocca mai le altre.

## Schede macchina

Sotto la barra, ogni macchina della configurazione sbloccata ha una scheda. La scheda di una macchina raggiungibile mostra:

- Gli indicatori **Datastore**, **Memoria** e **Container**.
- Il sistema operativo, il numero di vCPU e il tempo di attività.
- I repository raggruppati per stato: in esecuzione, montati o fermi.
- **Backup**: il numero di repository con backup verificato, l'età dell'ultima esecuzione e un avviso quando un repository in esecuzione non ha backup.
- Chip per i certificati e la loro prossima scadenza, l'ultimo scrub dell'archiviazione e le licenze valide.

Una macchina che non risponde appare come scheda «Non raggiungibile», con il suggerimento di controllare che sia accesa e raggiungibile. Il pulsante di aggiornamento di una scheda rilegge solo quella macchina. **Apri la macchina** apre la pagina propria della macchina.

Le schede richiedono che la configurazione sia sbloccata. Finché è bloccata, la pagina mostra al suo posto l'avviso di blocco. Se il piano non include la console web, la pagina mostra un link al piano, e se la configurazione sbloccata non contiene alcuna macchina lo dice.

## La pagina di una macchina o di un repository

Entrambe le pagine iniziano da come stanno le cose. I numeri arrivano dalla macchina stessa, pochi secondi dopo l'apertura della pagina.

Sotto ci sono le cose che si fanno più spesso, come una copia, un backup con un test o uno sguardo al log. Questa macchina o questo repository è già inserito. Poi la pagina di una macchina elenca i suoi repository e la pagina di un repository mostra le sue ultime esecuzioni. L'elenco completo dei comandi si apre da una riga più in basso.

**Nomi senza app** elenca i repository che le impostazioni indicano per una macchina e che la macchina non ha. **Rimuovi il nome** controlla di nuovo la macchina e chiede conferma prima di cambiare qualcosa.

## Richiedi altro

Ogni riquadro di utilizzo include un pulsante **Richiedi altro** per gli amministratori dell'organizzazione. Apre una finestra in cui indicare la quantità desiderata e, facoltativamente, una nota. L'invio registra la richiesta, e il riquadro mostra la quantità in sospeso al posto del pulsante. Per ogni tipo resta aperta una sola richiesta alla volta.
