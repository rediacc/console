---
title: Console web
description: Esegui l'intera CLI rdc dal browser con moduli, selettori di risorse, approvazioni e cronologia delle esecuzioni
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: it
sourceHash: "ce58fbd1a08359b1"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Console web

La console web è un'interfaccia nel browser sopra la CLI `rdc`, su `/account/console`. Viene generata dal contratto della CLI, quindi ogni comando ha un modulo con convalida e selettori di risorse, e i nuovi comandi compaiono automaticamente. Ogni comando che può [essere eseguito tramite un proxy](/it/docs/proxy-and-executor#what-can-run-through-a-proxy) ha anche un pulsante Run.

La console è una funzionalità a pagamento, nascosta nel piano Gratuito, e vincolata al ruolo, così un admin dell'organizzazione controlla chi la vede.

## Sbloccare la configurazione

La console legge macchine, repository e altre risorse dall'[archivio di configurazione](/it/docs/config-storage) cifrato e le decifra nel browser.

- **Bloccata**, si possono sfogliare il catalogo dei comandi e ogni modulo.
- **Sbloccata**, i comandi vengono eseguiti e i selettori si riempiono dalla configurazione. Sblocca con una chiave di sblocco o con il codice di ripristino.

Uno sblocco serve ogni scheda aperta, e un ricaricamento resta sbloccato. Un segreto compare mascherato, e un solo valore alla volta viene mostrato per 2 minuti. La configurazione si blocca su richiesta, all'uscita dall'account o dopo il tempo di inattività scelto dal membro (da 5 minuti a 4 ore, 30 minuti per impostazione predefinita), entro il limite dell'organizzazione. Quando un team ha più configurazioni, la console apre quella predefinita del team. Vedi [Configurazioni per team](/it/docs/config-storage#configs-per-team).

## Eseguire un comando

1. Trova il comando nel catalogo o con la palette dei comandi (Cmd-K o Ctrl-K).
2. Compila il modulo. Ogni selettore elenca macchine, repository, datastore, storage, cluster, provider cloud e strategie di backup, e viene accettato anche un valore digitato a mano.
3. Fai clic su **Esegui**. Il comando e le chiavi delle parti della configurazione che il servizio apre per esso viaggiano cifrati verso il servizio di comandi, e l'output torna in streaming. Vedi [che cosa apre il servizio di comandi ospitato, e per quanto tempo](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copia in un terminale o in uno script la riga di comando CLI equivalente mostrata nel modulo.

Un selettore filtra in modo dipendente: scegliere una macchina restringe a essa il selettore dei repository, e un costruttore di ref compone `name:tag@machine`. Alcuni selettori eseguono un comando in tempo reale, per esempio i container su una macchina.

Molti comandi che modificano la configurazione, come `config set` o `machine add`, vengono eseguiti anche sul servizio di comandi. Il servizio restituisce la modifica, e il browser la controlla e la salva. I comandi che non possono essere eseguiti lì, come `config edit`, vanno all'editor di configurazione della console, dove la modifica viene cifrata e inviata. Vedi [Proxy ed executor](/it/docs/proxy-and-executor) per sapere quali comandi girano da remoto.

## Approvazioni

Un comando pericoloso modifica o elimina dati su una macchina o su un repository e richiede un'approvazione.

- **Safe mode (predefinita).** La console mostra il comando completo e chiede un tocco della chiave di approvazione, valido una sola volta per quel comando.
- **Consenti a proprio rischio.** Quando l'organizzazione lo abilita, un membro lo attiva per un periodo da 15 minuti a 8 ore. Un banner mostra l'ora di fine, e termina in anticipo quando la configurazione si blocca.
- **Non coperti.** I repository grand e le eliminazioni di interi repository chiedono conferma anche mentre Consenti a proprio rischio è attivo, e Consenti a proprio rischio non copre i comandi che un'IA propone. L'IA ti chiede conferma prima di alcuni passaggi, e altri passaggi possono partire senza una domanda.

Per impostazione predefinita la passkey di sblocco approva anche. Vedi [Chiavi di sblocco e chiavi di approvazione](/it/docs/config-storage#unlock-keys-and-approval-keys).

## Aggiungere una macchina

Il servizio di comando si connette solo alle macchine con un'identità host registrata. Per una macchina nuova, la console mostra l'impronta, e un admin la conferma una volta. Una chiave host cambiata viene rifiutata finché un admin non conferma la nuova.

## Navigare

- **Le pagine delle risorse** elencano macchine, repository e job, con i comandi collegati come azioni.
- **La cronologia delle esecuzioni** conserva le esecuzioni passate per sessione, per rivederne l'output ed eseguirle di nuovo con gli stessi parametri.

## Correlati

- [Archivio di configurazione](/it/docs/config-storage)
- [Proxy ed executor](/it/docs/proxy-and-executor)
- [Modello di sicurezza](/it/docs/security-model)
