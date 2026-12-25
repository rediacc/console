---
title: Finestra senza presidio e chiave della macchina
description: Lascia che l'agente Rediacc continui a lavorare quando nessuno è presente, per una finestra fissa o con una chiave della macchina, e i rischi di ciascuna soluzione.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: it
sourceHash: "a90549edbe4dcd1a"
sourceCommit: "ad1f34d80f1620aa8fa9c49de96d59e6d4c5e49d"
---

Per impostazione predefinita, sulle macchine di un team non succede nulla quando nessuno è presente. Un admin del team può consentire all'agente di continuare a lavorare senza presidio per una finestra fissa, mentre il proprietario dell'organizzazione può invece scegliere una chiave della macchina, che funziona per 30 giorni al massimo. Entrambe valgono solo per le correzioni auto-safe ([Operazioni agentiche](/it/docs/agentic-operations#findings)).

## Aprire una finestra

1. Allo sblocco, un admin del team spunta **Lascia lavorare l'agente quando non c'è nessuno**.
2. Scegli 8, 12 o 24 ore.
3. Leggi l'avviso qui sotto e spunta la sua casella. Parte deselezionata, e la finestra si apre solo dopo che è stata spuntata. L'accettazione viene registrata con la versione del testo, l'ora, l'utente e l'organizzazione. Una nuova versione del testo chiede di nuovo la conferma prima dell'uso successivo.

Durante la finestra:

- L'executor apre nella sua memoria di lavoro le macchine e i repository approvati, la chiave SSH e le impostazioni della configurazione ([dettagli](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). L'approvazione resta sigillata sul server account fino alla scadenza.
- Esegue i controlli all'intervallo del team e applica solo correzioni auto-safe.
- Ogni altra correzione e ogni scelta che potrebbe far perdere dati attende come scheda di domanda nella chat automatica, e gli admin del team ricevono una notifica e un avviso.
- L'executor invia un rapporto ogni 2 minuti. Una finestra silenziosa per 10 minuti viene contrassegnata come interrotta, si apre un finding agent-stopped, e l'admin che l'ha aperta e gli admin del team vengono avvisati.

## Fine della finestra

L'executor non avvia nuovo lavoro e chiede all'admin che ha aperto la finestra di scegliere tra due risposte. **Continua fino al termine dell'attività in corso (al massimo 2 ore)** lascia proseguire l'attività in corso finché non è conclusa, al più tardi fino alla scadenza dell'approvazione, poi rimuove il container. **Rimuovi subito il container** lo rimuove immediatamente. Quando il lavoro è terminato, l'executor scarta le parti aperte della configurazione. La cronologia della chat dell'agente viene conservata.

## Rischi

Quando nessuno osserva, l'agente può fermare un servizio, eliminare dati toccati da una correzione o applicare una modifica sbagliata. Rediacc usa l'IA, e l'IA può commettere errori. I Termini di Rediacc si applicano a tutto ciò che l'agente fa in una finestra.

I passaggi che comportano perdita di dati non sono mai coperti da una finestra, da un'autorizzazione o da una concessione. Ognuno pone la propria domanda quando viene eseguito. La modalità resta disattivata per ogni installazione finché il testo di consenso in vigore non è contrassegnato come rivisto da Rediacc, e fino ad allora l'opzione è disabilitata con questo motivo.

## La chiave della macchina

Il proprietario di un'organizzazione può scegliere una chiave custodita da una macchina, per controlli senza presidio e senza finestra. Apre le macchine e i repository approvati, la chiave SSH e le impostazioni della configurazione, e non contiene la chiave dell'organizzazione. Ha lo stesso limite auto-safe e la stessa verifica preventiva.

Il testo di avviso è più severo: finché non viene revocata o non scade (dopo al massimo 30 giorni), la chiave sulla macchina può aprire le macchine e i repository approvati con i loro segreti. L'accettazione viene registrata a parte e la chiave compare in elenco con un pulsante **Revoca**. Una chiave rubata è una violazione, e il proprietario viene informato tramite l'avviso di violazione. Attivala solo su una macchina attendibile sia fisicamente sia dal punto di vista amministrativo.

## Correlati

- [Operazioni agentiche](/it/docs/agentic-operations)
- [Avvisi di sicurezza](/it/docs/security-advisories)
- [Modello di sicurezza](/it/docs/security-model)
