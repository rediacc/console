---
title: L'IA nel portale web
description: La chat dell'assistente della console, l'elenco dei provider di IA e la pagina di utilizzo e crediti IA nel portale web Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 13
language: it
sourceHash: "ec4ebd23e579d14a"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# L'IA nel portale web

Il portale web offre tre pagine di IA: la chat dell'assistente, l'elenco dei provider da cui attinge la chat e una pagina che riporta l'utilizzo dei modelli e il saldo dei crediti Rediacc AI. Ogni sezione qui sotto indica a cosa serve la pagina e le sue azioni principali.

## Chat dell'assistente

La chat dell'assistente, su **/account/console/ai**, è una conversazione con un modello in grado di leggere e gestire l'infrastruttura dell'organizzazione con gli stessi comandi offerti dalla [console web](/it/docs/web-console). Serve per domande come quali repository sono in esecuzione, quando è stato eseguito l'ultimo backup di ciascuno o se qualcosa non funziona, e per agire sulla risposta.

Azioni principali:

- **Fare una domanda o dare un'istruzione.** Il campo di composizione invia un messaggio, e Stop interrompe una risposta ancora in streaming. I suggerimenti iniziali nella chat vuota riguardano macchine, repository, backup e stato di salute.
- **Aggiungere contesto.** Una chat aperta dalla pagina di una macchina o di un repository può allegare quella risorsa, così la domanda non richiede nomi.
- **Scegliere modello ed effort.** Entrambi i selettori usano per impostazione predefinita l'impostazione del profilo del provider e valgono per il messaggio successivo.
- **Approvare i comandi.** Ogni comando proposto dall'assistente che modifica o elimina dati chiede la propria approvazione: la chat mostra il comando completo e un tocco con la chiave di approvazione esegue esattamente quel comando, una sola volta. Vale in ogni modalità, Dangerously allow compreso, quindi l'assistente non esegue mai un comando pericoloso senza il tocco di una persona. Vedi [Approvazioni](/it/docs/config-storage#approvals).
- **Modificare e creare rami.** Un messaggio modificato conserva la versione precedente, e le frecce di versione permettono di spostarsi tra i rami.
- **Gestire la cronologia.** Le conversazioni sono ordinate per uso recente, possono essere fissate, riaperte ed eliminate. Per riaprire una conversazione salvata la configurazione deve essere sbloccata.

La chat legge il profilo IA dalla configurazione cifrata, quindi l'invio è disattivato mentre la configurazione è bloccata. Per lo sblocco vedi [Archiviazione della configurazione](/it/docs/config-storage). I contatori di token accanto a una risposta mostrano i token di input e di output, e un indicatore dei crediti mostra il saldo quando il provider è Rediacc AI.

## Provider di IA

L'elenco dei provider, su **/account/console/ai-providers**, stabilisce quali modelli può usare l'assistente. Ogni provider è un profilo: un preset (per esempio Anthropic o un endpoint personalizzato), un URL di base, un modello, una dimensione massima di output e un effort predefinito facoltativo. Le chiavi vengono scritte nella configurazione cifrata e non vengono mai inviate a Rediacc.

Azioni principali:

- **Aggiungi provider** apre il modulo del profilo, e Modifica cambia un profilo esistente. Una chiave lasciata vuota mantiene quella memorizzata.
- **Test** esegue una chiamata reale in cui il modello deve richiamare uno strumento di prova e rispondere. Il risultato indica esito positivo o negativo con il motivo, lo stato HTTP, la latenza e le capacità osservate (streaming, strumenti).
- **Imposta come predefinito** contrassegna il profilo con cui parte l'assistente.
- **Rimuovi** elimina il profilo dalla configurazione.

I provider sono legati a una configurazione. I provider dell'organizzazione valgono per ogni team che non ne ha di propri, e i provider del team hanno la precedenza per quel team. Proprietari e amministratori gestiscono i provider dell'organizzazione, e gli amministratori del team quelli del proprio team. Un'organizzazione può anche limitare i modelli che i suoi membri possono usare, dal blocco della policy dei modelli nella stessa pagina.

## Utilizzo dell'IA e crediti

La pagina su **/account/ai-credits**, mostrata come scheda IA delle impostazioni dell'account, riporta per cosa sono stati usati i modelli e qual è il saldo dei crediti Rediacc AI. Serve per controllare i costi e individuare un consumo inatteso.

Azioni principali:

- **Scegliere un periodo.** Il selettore del periodo imposta la finestra di tutte le tabelle.
- **Leggere l'utilizzo.** L'utilizzo è suddiviso per giorno, per modello e per membro, con chiamate, chiamate non riuscite e token di input, di output e in cache. Un proprietario o un amministratore vede tutti i membri su tutti i provider, mentre un membro vede solo il proprio utilizzo.
- **Esporta CSV** scarica l'utilizzo del periodo.
- **Leggere il saldo dei crediti.** Nei piani che includono Rediacc AI, il saldo e i lotti di crediti mostrano quanto è stato assegnato, quando scade ogni lotto e il suo stato (attivo, scaduto o rimborsato). Un saldo basso viene segnalato, e i crediti si aggiungono tramite il supporto. Quando Rediacc AI è disattivato per l'organizzazione, o in pausa per tutti, la pagina lo indica.

Qui viene riportato anche l'utilizzo con le chiavi dei provider dell'organizzazione, che il piano includa o meno crediti Rediacc AI.
