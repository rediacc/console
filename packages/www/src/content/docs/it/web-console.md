---
title: Console Web
description: Esegui l'intera CLI rdc dal browser con moduli, selettori di risorse, approvazioni e cronologia delle esecuzioni
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: it
sourceHash: "4b1ca8c6ba7c7344"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Console Web

La console web è un'interfaccia del browser sopra l'intera CLI `rdc`. Ogni comando della CLI compare nella console con un modulo, la validazione, i selettori di risorse e un pulsante Esegui. La console è generata dal contratto della CLI, quindi ogni comando che la CLI possiede è presente anche nella console, e i comandi nuovi compaiono in automatico.

Si trova nel portale web, all'indirizzo `/account/console`.

## Disponibilità

La console web è una funzione a pagamento. È inclusa nei piani a pagamento e nascosta nel piano Community. L'accesso dipende anche dal ruolo, quindi è un amministratore dell'organizzazione a decidere chi la vede.

## Rapporto con l'archivio di configurazione

La console legge le risorse (macchine, repository e così via) dall'archivio di configurazione cifrato e le decifra solo nel browser.

- **Finché è bloccata**, l'intero catalogo dei comandi, il modulo di ogni comando e i suoi parametri restano consultabili.
- **Per eseguire comandi e usare i selettori**, la configurazione viene prima sbloccata con una chiave di sblocco: una passkey con PRF o il codice di recupero (vedi [Archivio di Configurazione](/it/docs/config-storage)).

La chiave dell'organizzazione resta dentro un worker in background del browser e non può essere esportata. Un solo sblocco vale per tutte le schede aperte e, dopo un ricaricamento, la configurazione resta sbloccata. I segreti compaiono mascherati e viene rivelato un solo valore alla volta, per 2 minuti. La configurazione si blocca a richiesta, all'uscita dall'account o dopo il tempo di inattività scelto dal membro (da 5 minuti a 4 ore, 30 per impostazione predefinita), entro il massimo fissato dall'organizzazione.

## Selettori di risorse

Una volta sbloccata, i moduli dei comandi sostituiscono i campi di testo libero con selettori alimentati dalla configurazione decifrata: macchine, repository, datastore, storage, cluster, provider cloud e strategie di backup. Alcuni selettori vengono risolti in diretta, eseguendo un comando, per esempio i container di una macchina o gli snapshot di un datastore.

I selettori si filtrano a vicenda: scegliere una macchina restringe il selettore dei repository a quella macchina. Per i riferimenti ai repository, un costruttore di riferimenti compone la forma completa `name:tag@machine` dalle singole scelte. I selettori sono suggerimenti, non vincoli, e anche un valore digitato a mano viene accettato.

## Eseguire i comandi

Il pulsante Esegui invia il comando al servizio dei comandi, sigillato end to end, insieme ai soli segreti che quel comando richiede. Il servizio lo esegue, restituisce l'output sigillato in streaming e dimentica i segreti quando il comando termina. Per capire come funziona e quali comandi girano così, vedi [Proxy ed Executor](/it/docs/proxy-and-executor).

I comandi che si limitano a modificare la configurazione (per esempio creare una voce di macchina) non vengono eseguiti da remoto. La console li indirizza all'editor di configurazione integrato, dove la modifica viene cifrata e inviata come qualsiasi altra modifica di configurazione.

Ogni modulo mostra anche la riga di comando CLI equivalente, così tutto ciò che si imposta nella console si può copiare direttamente in un terminale o in uno script.

## Approvazioni

Un comando pericoloso, cioè che modifica o elimina dati su una macchina o un repository, richiede un'approvazione.

- **Modalità sicura (predefinita).** La console mostra il comando completo e chiede un tocco con la chiave di approvazione. L'approvazione copre esattamente quel comando, una sola volta.
- **Dangerously allow.** Quando l'organizzazione lo abilita, un membro lo attiva per un periodo da 15 minuti a 8 ore. I comandi pericolosi vengono allora eseguiti senza tocco, un banner mostra l'ora di fine in ogni pagina e termina prima se la configurazione si blocca.
- **Chiede sempre.** I repository grand, l'eliminazione di interi repository e ogni comando proposto da un'IA richiedono approvazione in ogni modalità.

Una chiave di approvazione è una passkey qualsiasi; per impostazione predefinita approva anche la passkey di sblocco. Vedi [Archivio di Configurazione](/it/docs/config-storage#unlock-keys-and-approval-keys).

## Macchine e identità dell'host

Il servizio dei comandi si collega solo alle macchine la cui identità host è registrata. Per una macchina nuova, un amministratore la registra una volta: la console esegue la scansione della chiave host della macchina e mostra la sua impronta, che l'amministratore conferma. Una macchina la cui chiave host cambia viene rifiutata finché un amministratore non conferma la nuova.

## Orientarsi nella console

- **Pagine delle risorse**: macchine, repository e job hanno ciascuno pagine di elenco e di dettaglio, con i comandi pertinenti come azioni.
- **Palette dei comandi**: Cmd-K (Ctrl-K) porta a qualsiasi comando o risorsa tramite il nome.
- **Cronologia delle esecuzioni**: le esecuzioni passate vengono conservate per sessione, per rivedere l'output e rieseguirle con gli stessi parametri.

## Pagine correlate

- [Archivio di Configurazione](/it/docs/config-storage), configurare e sbloccare l'archivio di configurazione cifrato
- [Proxy ed Executor](/it/docs/proxy-and-executor), il modello di esecuzione dietro il pulsante Esegui
- [Modello di sicurezza](/it/docs/security-model), approvazioni, il servizio dei comandi e ciò che il browser protegge
