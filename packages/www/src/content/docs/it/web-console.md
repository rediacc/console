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
sourceHash: "e8f995153b58eca2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Console web

La console web è un'interfaccia nel browser sopra la CLI `rdc`, su `/account/console`. Viene generata dal contratto della CLI, quindi ogni comando ha un modulo, la convalida, selettori di risorse e un pulsante Run, e i nuovi comandi compaiono automaticamente.

La console è una funzionalità a pagamento, nascosta nel piano Gratuito, e vincolata al ruolo, così un admin dell'organizzazione controlla chi la vede.

## Sbloccare la configurazione

La console legge macchine, repository e altre risorse dall'[archivio di configurazione](/it/docs/config-storage) cifrato e le decifra solo nel browser.

- **Bloccata**, si possono sfogliare il catalogo dei comandi e ogni modulo.
- **Sbloccata**, i comandi vengono eseguiti e i selettori si riempiono dalla configurazione. Sblocca con una passkey PRF o con il codice di ripristino.

Uno sblocco serve ogni scheda aperta, e un ricaricamento resta sbloccato. Un segreto compare mascherato, e un solo valore alla volta viene mostrato per 2 minuti. La configurazione si blocca su richiesta, all'uscita dall'account o dopo il tempo di inattività scelto dal membro (da 5 minuti a 4 ore, predefinito 30), entro il limite dell'organizzazione. Quando un team ha più configurazioni, la console apre quella predefinita del team. Vedi [Configurazioni per team](/it/docs/config-storage#configs-per-team).

## Eseguire un comando

1. Trova il comando nel catalogo o con la palette dei comandi (Cmd-K o Ctrl-K).
2. Compila il modulo. Ogni selettore elenca macchine, repository, datastore, storage, cluster, provider cloud e strategie di backup, e viene accettato anche un valore digitato a mano.
3. Fai clic su **Run**. Il comando e solo i segreti che gli servono viaggiano cifrati verso il servizio di comando, e l'output torna in streaming.
4. Copia in un terminale o in uno script la riga di comando CLI equivalente mostrata nel modulo.

Un selettore filtra in modo dipendente: scegliere una macchina restringe a essa il selettore dei repository, e un costruttore di ref compone `name:tag@machine`. Alcuni selettori eseguono un comando in tempo reale, per esempio i container su una macchina.

Un comando che modifica solo la configurazione, come creare la voce di una macchina, non viene eseguito da remoto. La console lo invia al proprio editor di configurazione, dove la modifica viene cifrata e inviata come qualsiasi modifica di configurazione. Vedi [Proxy ed executor](/it/docs/proxy-and-executor) per sapere quali comandi girano da remoto.

## Approvazioni

Un comando pericoloso modifica o elimina dati su una macchina o su un repository e richiede un'approvazione.

- **Safe mode (predefinita).** La console mostra il comando completo e chiede un tocco della chiave di approvazione, valido una sola volta per quel comando.
- **Dangerously allow.** Quando l'organizzazione la abilita, un membro la attiva per un periodo da 15 minuti a 8 ore. Un banner mostra l'ora di fine, e termina in anticipo quando la configurazione si blocca.
- **Non coperti.** I repository grand e le eliminazioni di interi repository chiedono conferma anche mentre Dangerously allow è attiva, e Dangerously allow non copre i comandi che un'AI propone.

Per impostazione predefinita la passkey di sblocco approva anche. Vedi [Chiavi di sblocco e chiavi di approvazione](/it/docs/config-storage#unlock-keys-and-approval-keys).

## Aggiungere una macchina

Il servizio di comando si connette solo alle macchine con un'identità host registrata. Per una macchina nuova, un admin conferma una volta l'impronta che la console mostra. Una chiave host cambiata viene rifiutata finché un admin non conferma la nuova.

## Navigare

- **Le pagine delle risorse** elencano macchine, repository e job, con i comandi collegati come azioni.
- **La cronologia delle esecuzioni** conserva le esecuzioni passate per sessione, per rivederne l'output ed eseguirle di nuovo con gli stessi parametri.

## Correlati

- [Archivio di configurazione](/it/docs/config-storage)
- [Proxy ed executor](/it/docs/proxy-and-executor)
- [Modello di sicurezza](/it/docs/security-model)
