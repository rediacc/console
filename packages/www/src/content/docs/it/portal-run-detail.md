---
title: Dettagli dell'esecuzione nel portale
description: La pagina di una singola esecuzione, con stato, autore, durata, passaggi e output, e i pulsanti Esegui di nuovo ed Esegui ora.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: it
sourceHash: "6ac3ff514d0cba57"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Dettagli dell'esecuzione nel portale

Ogni esecuzione salvata ha una pagina all'indirizzo **/account/console/runs/:runId**, raggiungibile dal link **Dettagli del job** in una riga di [Esecuzioni](/it/docs/portal-runs). Il titolo recita «comando su macchina», con l'ID dell'esecuzione in piccolo sotto.

## Configurazione bloccata

L'output di un'esecuzione è sigillato con la chiave di configurazione dell'organizzazione. Finché la configurazione è bloccata, la pagina mostra solo un lucchetto e **Sblocca per vedere questa esecuzione**, con la richiesta di sblocco. Dell'esecuzione non viene letto né disegnato nulla prima dello sblocco, perché già comando e stato rivelerebbero che cosa è stato eseguito.

## Dati e passaggi

Dopo lo sblocco, una scheda elenca:

- **Stato**, come testo e come badge.
- **Eseguita da**, l'utente connesso o un collega.
- **Avviata**, nell'ora locale del browser.
- **Durata**, oppure **In corso** finché l'esecuzione prosegue.
- **Codice di errore**, per un'esecuzione fallita.

Un'esecuzione che ha riportato passaggi cronometrati aggiunge una scheda **Passaggi** con il tempo di ciascuno.

## Output

La scheda **Risultato** mostra gli ultimi 8 KB di ciò che l'esecuzione ha stampato. Se l'output era più lungo, una riga segnala che sono mostrati solo gli ultimi 8 KB. Un'esecuzione che non ha stampato nulla riporta **Nessun output registrato.**, e un output che non si apre con la chiave attuale lo dice in rosso.

## Processo in corso

Un'esecuzione scollegata ancora in volo aggiunge una sezione **Processo in corso** che segue il job sulla sua macchina, con passaggi e log. Un'esecuzione conclusa non interroga mai l'executor, così una macchina che non conosce più il job non può trasformare una risposta salvata in un errore.

## Esegui di nuovo ed Esegui ora

**Esegui di nuovo** scrive nel Terminale la riga di comando salvata senza eseguire nulla, quindi alla pressione di Invio valgono tutti i controlli abituali. Le opzioni rimosse dal mascheramento dei segreti restano vuote e sono nominate sotto **Inseriscile di nuovo**, mentre quelle che questa versione non ha più vengono scartate e nominate a loro volta. Il pulsante aspetta che l'esecuzione abbia risposto ed è disattivato, con il motivo, quando il comando non esiste più.

**Esegui ora** compare solo all'autore dell'esecuzione, e solo per un comando non distruttivo che non aveva argomenti mascherati. Un clic invia gli argomenti salvati e apre la pagina della nuova esecuzione. Per un'esecuzione avviata dall'assistente viene offerto invece **Apri la conversazione**.

## Esecuzioni non disponibili

Un'esecuzione eliminata dopo 30 giorni, mai esistita o appartenente a un team che chi guarda non può vedere riceve un'unica pagina neutra: **Questa esecuzione non è disponibile. Le esecuzioni vengono conservate per 30 giorni.** con un link di ritorno a Esecuzioni. La risposta è la stessa in ogni caso, quindi non rivela nulla sulle esecuzioni di un altro team. Una lettura che fallisce per un altro motivo mostra una frase e **Ricarica**, che si limita a rileggere.
