---
title: Dettagli dell'esecuzione nel portale
description: La pagina di una singola esecuzione, con stato, autore, durata, passaggi e output, e i pulsanti Esegui di nuovo ed Esegui ora.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: it
sourceHash: "774576272a299b44"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Dettagli dell'esecuzione nel portale

Ogni esecuzione salvata ha una pagina all'indirizzo **/account/console/runs/:runId**, raggiungibile dal link **Dettagli del job** in una riga di [Esecuzioni](/it/docs/portal-runs). Il titolo recita «comando su macchina», con l'ID dell'esecuzione in piccolo sotto.

## Configurazione bloccata

L'output di un'esecuzione è cifrato con la chiave di configurazione dell'organizzazione. Finché la configurazione è bloccata, la pagina mostra solo un lucchetto e **Sblocca per vedere questa esecuzione**, con la richiesta di sblocco. Dell'esecuzione non viene letto né disegnato nulla prima dello sblocco, perché già comando e stato rivelerebbero che cosa è stato eseguito.

## Dati

Dopo lo sblocco, la pagina elenca:

- **Stato**, come testo e come badge.
- **Eseguita da**, l'utente connesso o un collega.
- **Avviata**, nell'ora locale del browser.
- **Durata**, oppure **In corso** finché l'esecuzione prosegue.
- **Codice di errore**, per un'esecuzione fallita.

Sotto i dati si trova la scheda dell'esecuzione. La chat e la pagina di un comando mostrano un'esecuzione con la stessa scheda.

## Risultato e output

La scheda ha due linguette:

- **Esecuzione** mostra i passaggi, con il tempo di ogni passaggio che lo ha riportato, e il risultato. Un'esecuzione fallita dice perché e che cosa ha lasciato dietro di sé.
- **Output grezzo** mostra il testo così come è stato stampato, al massimo gli ultimi 8 KB. **Copia** lo porta negli appunti, e il pulsante diventa **Copia (parziale)** quando l'output era più lungo.

L'output salvato di un comando eseguito dall'assistente si apre con una sola pressione di **Mostra l'output**, perché può contenere valori che erano nascosti all'assistente. Un'esecuzione che non ha stampato nulla riporta **Nessun output registrato.** Un output che la chiave attuale non apre riporta **Impossibile aprire l'output.**

## Un job che continua

Un'esecuzione scollegata ancora in corso segue il suo job sulla macchina, e i passaggi compaiono nella scheda man mano che arrivano. Un'esecuzione conclusa non interroga mai l'executor, così una macchina che non conosce più il job non può trasformare una risposta salvata in un errore.

## Esegui di nuovo ed Esegui ora

**Esegui di nuovo** scrive nella casella di testo dell'assistente la riga di comando salvata senza eseguire nulla, quindi alla pressione di Invio valgono tutti i controlli abituali. Le opzioni rimosse dal mascheramento dei segreti restano vuote e sono nominate sotto **Inseriscile di nuovo**, mentre quelle che questa versione non ha più vengono scartate e nominate a loro volta. Il pulsante aspetta che l'esecuzione abbia risposto ed è disattivato, con il motivo, quando il comando non esiste più.

**Esegui ora** compare solo all'autore dell'esecuzione, e solo per un comando non distruttivo che non aveva argomenti mascherati. Un clic invia gli argomenti salvati e apre la pagina della nuova esecuzione. Per un'esecuzione avviata dall'assistente viene offerto invece **Apri la conversazione**.

## Esecuzioni non disponibili

Un'esecuzione eliminata dopo 30 giorni, mai esistita o appartenente a un team che chi guarda non può vedere riceve un'unica pagina neutra: **Questa esecuzione non è disponibile. Le esecuzioni vengono conservate per 30 giorni.** con il link **Torna ai processi**. La risposta è la stessa in ogni caso, quindi non rivela nulla sulle esecuzioni di un altro team. Una lettura che fallisce per un altro motivo mostra una frase e **Ricarica**, che si limita a rileggere.
