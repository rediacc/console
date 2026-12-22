---
title: Inventario del portale
description: La home page Inventario, con la barra di utilizzo di archiviazione backup, slot macchina e crediti IA e una scheda di stato per ogni macchina.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: it
sourceHash: "73778dfdcc7a63a1"
sourceCommit: "179579d10a0f5e61d32cf703b58c6ba864638a9a"
---

# Inventario del portale

L'inventario è la home del portale, all'indirizzo **/account/dashboard**. Risponde a colpo d'occhio a due domande: quanta parte del piano è in uso e se ogni macchina è in salute.

## Barra di utilizzo

La barra sopra le schede contiene tre riquadri, in quest'ordine:

- **Archiviazione backup** mostra lo spazio di backup ospitato usato rispetto alla quota del piano. Quando le macchine segnalano backup non riusciti nelle ultime 24 ore, il riquadro aggiunge il conteggio e quante macchine hanno risposto.
- **Slot macchina** mostra gli slot in uso rispetto al totale della sottoscrizione. Una macchina occupa uno slot mentre una licenza viene emessa o rinnovata su di essa e per le 5 ore successive. Una seconda riga conta le macchine diverse di questo mese (UTC) rispetto al limite mensile e diventa ambra quando ci si avvicina.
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

## Richiedi altro

Ogni riquadro di utilizzo include un pulsante **Richiedi altro** per gli amministratori dell'organizzazione. Apre una finestra in cui indicare la quantità desiderata e, facoltativamente, una nota. L'invio registra la richiesta, e il riquadro mostra la quantità in sospeso al posto del pulsante. Per ogni tipo resta aperta una sola richiesta alla volta.
