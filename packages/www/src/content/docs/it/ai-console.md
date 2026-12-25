---
title: L'AI nel portale web
description: La chat dell'assistente della console, l'elenco dei provider AI e la pagina di utilizzo e crediti AI nel portale web di Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: it
sourceHash: "07363a9a4d1aebb3"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Il portale web contiene tre pagine AI: la chat dell'assistente, l'elenco dei provider a cui attinge la chat e una pagina che riporta l'utilizzo dei modelli e il saldo dei crediti AI di Rediacc. La chat legge il proprio profilo AI dalla configurazione cifrata, quindi l'invio è disabilitato finché la configurazione è bloccata ([Archivio di configurazione](/it/docs/config-storage)).

## Chat dell'assistente

La chat su **/account/console/ai** è una conversazione con un modello che può leggere e gestire l'infrastruttura dell'organizzazione tramite gli stessi comandi della [console web](/it/docs/web-console). Risponde a domande come quali repository sono in esecuzione, quando è stato eseguito l'ultimo backup di ciascuno o se qualcosa non è integro, e agisce in base alla risposta.

1. Apri la chat e scrivi una domanda o un'istruzione. Stop interrompe una risposta ancora in streaming.
2. Per non dover indicare una risorsa, apri la chat da una pagina di macchina o di repository, che la allega come contesto.
3. Se vuoi, scegli il modello e l'impegno (effort). Entrambi seguono per impostazione predefinita il profilo del provider e valgono per il messaggio successivo.
4. Controlla ogni comando che la chat trattiene in attesa di approvazione. La chat mostra il comando completo, e un'approvazione esegue quel comando una volta. Alcune approvazioni richiedono un tocco della passkey. Dangerously allow non copre i comandi che l'AI propone ([Approvazioni](/it/docs/config-storage#approvals)).

L'AI può sbagliare. Chiede prima di alcuni passaggi, e altri passaggi possono essere eseguiti senza chiedere: legge log e file, crea snapshot di backup, crea fork e apporta in un fork modifiche che si possono annullare. Un comando shell consentito in un fork può eliminare file al suo interno. Prima di iniziare, assicurati di avere un backup collaudato.

Un messaggio modificato conserva la versione precedente, e le frecce di versione permettono di passare da un ramo all'altro. Le conversazioni sono elencate per uso recente e possono essere fissate, riaperte ed eliminate. Aprire una conversazione salvata richiede la configurazione sbloccata. Accanto a una risposta, i contatori di token mostrano i token in ingresso e in uscita, e un chip dei crediti mostra il saldo quando il provider è l'AI di Rediacc.

## Provider AI

L'elenco su **/account/console/ai-providers** decide quali modelli può usare l'assistente. Un provider è un profilo: un preset (come Anthropic o un endpoint personalizzato), un URL di base, un modello, una dimensione massima di output e un effort predefinito facoltativo. Le chiavi vengono scritte nella configurazione cifrata. Se usi il nostro servizio di comandi ospitato, le apre nella sua memoria di lavoro per chiamare il tuo fornitore; il nostro server account le conserva solo in forma cifrata. Se gestisci un tuo servizio, restano sui tuoi server.

1. Seleziona **Add provider**, compila il profilo e salva. Edit modifica un profilo esistente, e una chiave lasciata vuota mantiene quella memorizzata.
2. Seleziona **Test**. Una chiamata reale deve usare uno strumento di prova e rispondere. Il risultato mostra esito positivo o negativo con un motivo, lo stato HTTP, la latenza e le capacità osservate (streaming, strumenti).
3. Seleziona **Make default** per impostare il profilo con cui parte l'assistente. **Remove** lo elimina dalla configurazione.

Ogni provider appartiene a una configurazione. Quelli dell'organizzazione valgono per ogni team che non ne ha di propri, e quelli del team hanno la precedenza per quel team. Proprietari e admin gestiscono i provider dell'organizzazione, e gli admin del team gestiscono quelli del proprio team. Il blocco della policy dei modelli nella stessa pagina limita i modelli che i membri possono usare.

## Utilizzo e crediti AI

La pagina su **/account/ai-credits**, mostrata come scheda AI delle impostazioni dell'account, riporta l'utilizzo dei modelli e il saldo dei crediti AI di Rediacc.

1. Scegli un periodo. Imposta la finestra per ogni tabella.
2. Leggi l'utilizzo per giorno, per modello e per membro: chiamate, chiamate fallite e token in ingresso, in uscita e in cache. Proprietari e admin vedono ogni membro, mentre i membri vedono solo il proprio.
3. Seleziona **Export CSV** per scaricare il periodo.

Nei piani che includono l'AI di Rediacc, i lotti di crediti mostrano quanto è stato concesso, quando scade ciascuno e il suo stato (active, expired o refunded). Un saldo basso viene segnalato e i crediti si aggiungono tramite il supporto. La pagina lo indica quando l'AI di Rediacc è disattivata per l'organizzazione o sospesa per tutti. Qui compare anche l'utilizzo con le chiavi dei provider dell'organizzazione.

## Correlati

- [Operazioni agentiche](/it/docs/agentic-operations)
- [Console web](/it/docs/web-console)
- [Archivio di configurazione](/it/docs/config-storage)
