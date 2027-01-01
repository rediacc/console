---
title: L'IA nel portale web
description: "La chat IA del portale: cosa può fare, quando chiede prima di modificare qualcosa e quando no, i provider IA, l'utilizzo e i crediti."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: it
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Il portale web contiene tre pagine IA: la chat dell'assistente, l'elenco dei provider a cui attinge la chat e una pagina che riporta l'utilizzo dei modelli e il saldo dei crediti Rediacc AI. La chat legge il proprio profilo IA dalla configurazione cifrata, quindi l'invio è disabilitato finché la configurazione è bloccata ([Archivio di configurazione](/it/docs/config-storage)).

**La chat modifica qualcosa senza chiedere?** Alcune cose sì. Chiede prima di alcuni passaggi e fa altre modifiche senza chiedere, come snapshot di backup, fork e modifiche dentro un fork. Le regole sono in [Chat dell'assistente](#assistant-chat).

## Chat dell'assistente

La chat su **/account/console/ai** è una conversazione con un modello che può leggere e gestire l'infrastruttura dell'organizzazione tramite gli stessi comandi della [console web](/it/docs/web-console). Risponde a domande come quali repository sono in esecuzione, quando è stato eseguito l'ultimo backup di ciascuno o se qualcosa non è integro, e agisce in base alla risposta.

1. Apri la chat e scrivi una domanda o un'istruzione. Stop interrompe una risposta ancora in streaming. I [comandi](#commands-in-the-text-box) vanno nella stessa casella.
2. Per non dover indicare una risorsa, apri la chat da una pagina di macchina o di repository, che la allega come contesto.
3. Se vuoi, scegli il modello e l'impegno (effort). Entrambi seguono per impostazione predefinita il profilo del provider e valgono per il messaggio successivo.
4. Controlla ogni comando che la chat trattiene in attesa di approvazione. La chat mostra il comando completo, e un'approvazione esegue quel comando una volta. Alcune approvazioni richiedono un tocco della passkey. Consenti a proprio rischio non copre i comandi che l'IA propone ([Approvazioni](/it/docs/config-storage#approvals)).

L'IA può sbagliare. Chiede prima di alcuni passaggi, e altri passaggi possono essere eseguiti senza chiedere: legge log e file, crea snapshot di backup, crea fork e apporta in un fork modifiche che si possono annullare. Un comando shell consentito in un fork può eliminare file al suo interno. Prima di iniziare, assicurati di avere un backup collaudato.

Un messaggio modificato conserva la versione precedente, e le frecce di versione permettono di passare da un ramo all'altro. Le conversazioni sono elencate per uso recente e possono essere fissate, riaperte ed eliminate. Aprire una conversazione salvata richiede la configurazione sbloccata. Accanto a una risposta, i contatori di token mostrano i token in ingresso e in uscita, e un chip dei crediti mostra il saldo quando il provider è Rediacc AI.

## Comandi nella casella di testo

La casella di testo della chat accetta comandi oltre alle parole. Un comando viene eseguito direttamente, e nessun modello viene interpellato. Funziona anche dove non è configurato alcun provider di IA.

1. Digita `rdc` e uno spazio. La casella diventa una riga di comando con suggerimenti. Oppure digita `/` per un menu di ciò che la chat sa fare, come i comandi, le ricette, i processi, una nuova chat e l'aiuto. Continuando a digitare si trova anche il comando corrispondente.
2. Premi Invio per eseguire la riga. Un comando che richiede un'approvazione chiede prima, come ovunque nella console. Una riga a cui manca qualcosa non viene eseguita, e **Compila tramite modulo** apre il suo modulo sul posto.
3. Incolla più righe che iniziano ciascuna con `rdc` per ottenere un elenco. Mostra ogni passaggio e che cosa lo ostacola prima che parta il primo, e il primo che fallisce ferma gli altri.
4. Premi la freccia su nella casella vuota per richiamare l'ultimo comando.

Un comando noto senza `rdc` viene solo proposto come comando. Invio lo manda all'assistente come parole. **Chiedi invece all'assistente** fa lo stesso con una riga che inizia con `rdc`.

**L'assistente legge questi comandi?** Con il messaggio successivo, sì: il comando e fino a 4.000 caratteri del suo output vanno al provider di IA. Ogni comando lo segnala, e una pressione lo nasconde all'assistente. **Nascondi i miei comandi all'assistente**, nel menu delle impostazioni della chat, lo fa per tutti i comandi di una persona. Proprietari e amministratori possono farlo per tutti i membri nella pagina dei provider di IA.

I comandi eseguiti mentre nessuna conversazione è aperta stanno in **I miei comandi**. L'assistente non li legge mai.

**Che cosa è in esecuzione?** Finché un comando è in esecuzione, è fallito senza che nessuno l'abbia visto o attende una risposta, un piccolo segnale accanto al pulsante di invio lo indica. Premendolo, o digitando `/runs` nella casella vuota, sopra la casella si apre un breve elenco da cui si apre ogni processo. Nelle altre pagine il segnale si trova accanto al pulsante dell'assistente. Tutti i processi degli ultimi 30 giorni stanno in [Processi](/it/docs/portal-runs).

## Impostazioni del portale nella chat

La chat può aiutare con il portale stesso. Risponde con pulsanti e schede disegnati dalla pagina, e nulla si apre o cambia prima di un clic.

1. **Trova un'impostazione.** Chiedi dove si trova un'impostazione, per esempio «Dove aggiungo un membro?». La risposta ha un pulsante **Mostrami** che apre la pagina e incornicia per un momento l'impostazione. Quando un ruolo non può aprire una pagina, la chat dice chi può.
2. **Ricevi consigli sulla sicurezza.** Chiedi «Cosa ci renderebbe più sicuri?». I proprietari e gli amministratori vedono al massimo tre punti aperti della [checklist di sicurezza](/it/docs/organization-security), ciascuno con un pulsante verso la sua pagina. È il browser a creare questo elenco, e l'IA non lo vede.
3. **Modifica un'impostazione personale.** Chiedi un'altra lingua del portale, un aspetto scuro o chiaro, oppure di attivare o disattivare le notifiche popup. Una scheda mostra il valore vecchio e quello nuovo. **Modifica** lo imposta, e **Annulla** ripristina il valore precedente.
4. **Rendi una regola più severa.** I proprietari e gli amministratori possono richiedere l'autenticazione a due fattori a tutti, o impostare un tempo di inattività più breve. La scheda dice prima chi è interessato dalla regola, e ogni modifica richiede una chiave di accesso. Una regola si può allentare solo nella sua pagina.

La chat non modifica membri, ruoli, piani, pagamenti, password o la cassaforte. Indica la pagina in cui è una persona a farlo. Non digitare password, chiavi o codici di recupero nella chat, perché la chat viene salvata.

## Provider IA

L'elenco su **/account/console/ai-providers** decide quali modelli può usare l'assistente. Un provider è un profilo: un preset (come Anthropic o un endpoint personalizzato), un URL di base, un modello, una dimensione massima di output e un effort predefinito facoltativo. Le chiavi vengono scritte nella configurazione cifrata, e il server account le conserva solo in forma cifrata. Per la chat IA, il servizio di comandi ospitato apre solo la chiave del provider in uso, nella sua memoria di lavoro ([che cosa apre, e per quanto tempo](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Con un servizio di comandi self-hosted, Rediacc non può aprirle.

1. Seleziona **Aggiungi provider**, compila il profilo e salva. Edit modifica un profilo esistente, e una chiave lasciata vuota mantiene quella memorizzata.
2. Seleziona **Prova**. Una chiamata reale deve usare uno strumento di prova e rispondere. Il risultato mostra esito positivo o negativo con un motivo, lo stato HTTP, la latenza e le capacità osservate (streaming, strumenti).
3. Seleziona **Imposta come predefinito** per impostare il profilo con cui parte l'assistente. **Rimuovi** lo elimina dalla configurazione.

Ogni provider appartiene a una configurazione. Quelli dell'organizzazione valgono per ogni team che non ne ha di propri, e quelli del team hanno la precedenza per quel team. Proprietari e admin gestiscono i provider dell'organizzazione, e gli admin del team gestiscono quelli del proprio team. Il blocco della policy dei modelli nella stessa pagina limita i modelli che i membri possono usare.

Con ogni messaggio, l'assistente invia al modello la lingua del portale e il ruolo della persona che scrive. Un proprietario o un amministratore può attivare l'invio anche del nome della persona, dei nomi dei suoi team e del nome dell'organizzazione. All'inizio questa opzione è disattivata. Per attivarla serve una chiave di accesso. Gli indirizzi email non vengono aggiunti. Il modello può ripetere questi dati in una risposta, e le risposte vengono salvate con la chat.

## Rediacc AI

Rediacc AI è prevista per il piano Enterprise e non è ancora disponibile. Con essa, un'organizzazione non ha bisogno di una propria chiave del provider. Rediacc sceglie il modello, e le richieste si pagano con i crediti. Sarà offerta con il piano Enterprise, nei paesi che il fornitore del modello consente.

1. Quando sarà disponibile, un proprietario o un amministratore apre **/account/ai-credits** e accetta il testo su Rediacc AI per l'organizzazione. I membri possono leggere il testo.
2. Il consenso può essere revocato nella stessa pagina o con un'email a [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI si ferma quindi per l'organizzazione.

Anthropic Ireland, Limited risponde alla chat, e Cloudflare, Inc. la inoltra. Sono sub-responsabili di Rediacc, e l'[Accordo sul trattamento dei dati](/it/data-processing-agreement) li nomina. I segreti noti vengono prima mascherati; i segreti sconosciuti e i dati personali no. I segreti con meno di sei caratteri non sempre vengono mascherati. Non usare Rediacc AI con categorie particolari di dati personali (per esempio dati sanitari) o con informazioni soggette al segreto professionale. L'[Informativa sulla privacy](/it/privacy-policy) indica per quanto tempo si conservano il testo e le registrazioni.

## Utilizzo e crediti IA

La pagina su **/account/ai-credits**, mostrata come scheda IA delle impostazioni dell'account, riporta l'utilizzo dei modelli e il saldo dei crediti Rediacc AI.

1. Scegli un periodo. Imposta la finestra per ogni tabella.
2. Leggi l'utilizzo per giorno, per modello e per membro: chiamate, chiamate fallite e token in ingresso, in uscita e in cache. Proprietari e admin vedono ogni membro, mentre i membri vedono solo il proprio.
3. Seleziona **Esporta CSV** per scaricare il periodo.

Nei piani che includono Rediacc AI, i lotti di crediti mostrano quanto è stato concesso, quando scade ciascuno e il suo stato (active, expired o refunded). Un saldo basso viene segnalato e i crediti si aggiungono tramite il supporto. La pagina lo indica quando Rediacc AI è disattivata per l'organizzazione o sospesa per tutti. Qui compare anche l'utilizzo con le chiavi dei provider dell'organizzazione.

## Correlati

- [Operazioni agentiche](/it/docs/agentic-operations)
- [Console web](/it/docs/web-console)
- [Archivio di configurazione](/it/docs/config-storage)
