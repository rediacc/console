---
title: "Modello di sicurezza: console, macchine e browser"
description: "Come il servizio di comando, i pass delle macchine e il browser proteggono i segreti, e cosa nessun progetto può impedire."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: it
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modello di sicurezza: console, macchine e browser

Questa pagina tratta cosa protegge un comando eseguito dalla console web, come le persone raggiungono le macchine e cosa custodisce il browser. Il modello più ampio è in [Modello di sicurezza](/it/docs/security-model).

## Il servizio di comando

Il servizio di comando esegue i comandi per la [console web](/it/docs/web-console) ([Proxy ed executor](/it/docs/proxy-and-executor)).

- Il browser verifica la chiave firmata del servizio, fissata nell'app web e nella CLI, prima di sigillare qualsiasi cosa per esso.
- Ciò che il browser sigilla è legato alla sessione, all'organizzazione e alla destinazione.
- Le sessioni terminano dopo 30 minuti di inattività e al massimo dopo 8 ore.
- Ogni comando e il suo output viaggiano sigillati tra il browser e il servizio di comandi, quindi il server account che sta tra i due trasporta solo testo cifrato.
- [La sezione successiva](#what-the-hosted-command-service-opens-and-for-how-long) dice che cosa apre il servizio di comandi ospitato.
- Una macchina senza identità host registrata viene rifiutata finché un admin non la registra una volta: scansione, poi conferma.

## Che cosa apre il servizio di comandi ospitato, e per quanto tempo

Una configurazione è conservata cifrata, in parti separate. Il browser o `rdc` consegna al servizio di comandi ospitato le chiavi delle parti che un lavoro apre, sigillate per quel servizio. Il servizio apre queste parti nella sua memoria di lavoro. Finché sono aperte, sono leggibili all'interno del servizio. Il servizio di comandi ospitato non riceve mai la chiave dell'organizzazione.

| Lavoro | Che cosa apre il servizio | Fino a quando |
|---|---|---|
| Comando su una macchina o un repository | Quella macchina o quel repository e ciò da cui dipende, con le credenziali e i segreti dei repository che ne fanno parte. Sempre anche le parti di base: la voce dell'account, i valori predefiniti, la chiave SSH della configurazione, le impostazioni dell'infrastruttura e la parte di stato (id di rete, e può contenere dati dei certificati) e l'elenco delle copie che rdc ha lasciato sulle macchine | Il comando è terminato, e così ogni job di cui segue l'avanzamento |
| Comando che non nomina alcuna macchina o repository, come `repo list` su tutte le macchine | Tutte le macchine, tutti i repository con i loro segreti, i datastore, i cluster, le strategie di backup, i token dei provider cloud e le parti di base. Non il token DNS di Cloudflare e non le chiavi dei fornitori di IA | Come sopra |
| Comando sulla configurazione stessa, come `config show` o `config set` | L'intera configurazione, comprese le chiavi di tutti i fornitori di IA. Pochi di questi comandi aprono meno. `backup store key set` e `backup store key remove` aprono solo la chiave dell'archivio di backup che nominano | Come sopra |
| Chat IA | L'intera configurazione su cui funziona la chat: chiavi SSH, credenziali e segreti di tutti i repository, token dei provider cloud e il token DNS di Cloudflare. Il registro dei repository eliminati resta nel browser. Vi restano anche le chiavi che possono eliminare negli archivi di backup del cliente. Delle chiavi dei fornitori di IA, solo quella in uso, e nessuna con un modello fornito da Rediacc | La risposta è terminata, e ogni job e attività in background che ha avviato è terminato |
| Test, elenco dei modelli e input vocale di un fornitore di IA | Solo quel fornitore: la sua chiave, il suo indirizzo e le sue impostazioni | La risposta è terminata |
| Esecuzione pianificata, finestra senza presidio o chiave della macchina | Le macchine e i repository approvati e le parti di base. Nessun token dei provider cloud e nessuna chiave dei fornitori di IA | L'esecuzione è terminata. Un'attività in corso può proseguire dopo una finestra se la persona che ha aperto la finestra lo sceglie, ma mai dopo la scadenza dell'approvazione |
| IA collegata tramite MCP remoto | Le macchine e i repository del grant con i loro segreti (tutti, se il grant non pone alcun limite) e le parti di base. Nessun token dei provider cloud e nessuna chiave dei fornitori di IA | Il grant è terminato, una versione più recente lo ha sostituito oppure il servizio è andato in sospensione. Le parti restano aperte tra una chiamata e l'altra |
| Servizio di comandi self-hosted, o `rdc` senza `--proxy` | Il servizio di comandi ospitato non viene usato e non apre nulla. Rediacc non riceve chiavi né segreti leggibili della configurazione | Non si applica |

- Alcuni comandi aprono più della macchina, del datastore o del cluster che nominano, perché lo confrontano con il resto della configurazione:
  - Tutti i repository con i loro segreti: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - I repository eliminati che sono ancora conservati: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, e `repo undelete`, che ne riporta indietro uno
  - Tutte le macchine: `cluster create`, `cluster scale`, `cluster destroy`
  - Tutti i datastore: `datastore delete`, `config reconcile`, `cluster destroy`
  - Il token DNS di Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- Il servizio riceve anche chiavi che aprono la policy della configurazione e dell'organizzazione, e una che controlla quale passaggio è stato approvato. Nessuna di esse apre un'altra parte della configurazione.
- Il servizio non possiede alcuna chiave con cui si possa salvare una configurazione. Restituisce ogni modifica, e il browser o `rdc` la controlla e la salva. Una modifica fatta tramite MCP remoto attende, sigillata, finché una persona non la approva nel browser.
- Un repository creato tramite il servizio di comandi ospitato riceve lì la sua chiave; il servizio la restituisce sigillata e non ne memorizza alcuna copia.
- Una chat IA che attende un'approvazione non detiene nulla, a meno che un job da essa avviato sia ancora in esecuzione. Un'attività in background che attende trattiene la configurazione fino al suo termine.
- La chat di un team non apre la configurazione condivisa dell'organizzazione, tranne l'unico fornitore di IA che la chat ne usa.
- Dopo il momento indicato nella tabella, nulla usa più le parti aperte. La memoria non viene sovrascritta in quel momento.
- Alcuni comandi scrivono una chiave SSH in un file temporaneo mentre si collegano, e poi eliminano il file.
- Nessun container serve due organizzazioni.
- L'approvazione di un'esecuzione pianificata resta sigillata sul server account fino alla scadenza.
- Con `--proxy`, `rdc` lavora attraverso il servizio di comandi verso cui è indirizzato, ospitato o self-hosted.

Questa sezione riguarda la configurazione. L'[Informativa sulla privacy](/it/privacy-policy) dice quali chat, risultati dei comandi e rapporti di attività Rediacc tratta.

## Accesso alle macchine

Le persone raggiungono le macchine con pass di macchina di breve durata: certificati SSH validi circa 8 ore, emessi sotto un'autorità che gli admin detengono. Un membro rimosso perde l'accesso alle macchine alla scadenza del pass, oppure subito tramite l'interruzione di emergenza.

## Nel browser

- La chiave dell'organizzazione resta all'interno di un solo worker in background e non può essere esportata.
- Le pagine mostrano i segreti mascherati e rivelano un solo valore alla volta, per 2 minuti.
- Una content security policy rigorosa consente script solo dall'origine propria dell'app web.

## Cosa nessun progetto può impedire

- Gli strumenti per sviluppatori sul browser sbloccato di una persona.
- Uno script in esecuzione nella pagina mentre è sbloccata.
- Un'app web malevola servita da un server non attendibile.
- Le estensioni del browser con accesso alla pagina.

## Correlati

- [Modello di sicurezza](/it/docs/security-model)
- [Console web](/it/docs/web-console)
- [Proxy ed executor](/it/docs/proxy-and-executor)
