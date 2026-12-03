---
title: Finestra senza presidio e chiave della macchina
description: Lascia che l'agente Rediacc continui a lavorare quando nessuno è presente, per una finestra fissa o con una chiave permanente della macchina, e i rischi di ciascuna soluzione.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: it
sourceHash: "a72ea4f03ce4025c"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Per impostazione predefinita, sulle macchine di un team non succede nulla quando nessuno è presente. Un admin del team può consentire all'agente di continuare a lavorare senza presidio per una finestra fissa, mentre il proprietario dell'organizzazione può invece scegliere una chiave permanente della macchina. Entrambe valgono solo per le correzioni auto-safe ([Operazioni agentiche](/it/docs/agentic-operations#findings)).

## Aprire una finestra

1. Allo sblocco, un admin del team spunta **Let the agent work while no one is here**.
2. Spunta prima la casella di avviso di pericolo. Parte deselezionata, e l'accettazione viene registrata con la versione del testo, l'ora, l'utente e l'organizzazione. Una nuova versione del testo chiede di nuovo la conferma prima dell'uso successivo.
3. Scegli 8, 12 o 24 ore.

Durante la finestra:

- L'executor tiene la chiave di configurazione solo in memoria, mai su disco, fino alla fine della finestra.
- Esegue i controlli all'intervallo del team e applica solo correzioni auto-safe.
- Ogni altra correzione, ogni strategia degli advisory e ogni scelta che potrebbe far perdere dati attende come scheda di domanda nella chat automatica, e gli admin del team ricevono una notifica e un avviso.
- L'executor invia un rapporto ogni 2 minuti. Una finestra silenziosa per 10 minuti viene contrassegnata come interrotta, si apre un finding agent-stopped, e l'admin che l'ha aperta e gli admin del team vengono avvisati.

## Fine della finestra

L'executor non avvia nuovo lavoro e chiede all'admin che ha aperto la finestra di scegliere tra due risposte. Continue lascia terminare l'attività in corso per al massimo 2 ore, poi rimuove il container. Remove now lo rimuove subito. In entrambi i casi la chiave viene eliminata e la cronologia della chat dell'agente viene conservata.

## Rischi

Quando nessuno osserva, l'agente può fermare un servizio, eliminare dati toccati da una correzione o applicare una modifica sbagliata. Rediacc usa l'AI, e l'AI può commettere errori. I Termini di Rediacc si applicano a tutto ciò che l'agente fa in una finestra.

I passaggi che comportano perdita di dati non sono mai coperti da una finestra, da un'autorizzazione o da una concessione. Ognuno pone la propria domanda quando viene eseguito. La modalità resta disattivata per ogni installazione finché il testo di consenso in vigore non è contrassegnato come rivisto da Rediacc, e fino ad allora l'opzione è disabilitata con questo motivo.

## La chiave permanente della macchina

Il proprietario di un'organizzazione può scegliere una chiave custodita dalla macchina che sblocca una copia della chiave dell'organizzazione per controlli senza presidio e senza finestra. Ha lo stesso limite auto-safe e la stessa verifica preventiva.

Il testo di avviso è più severo: finché non viene revocata, la chiave sulla macchina può leggere ogni configurazione dell'organizzazione. L'accettazione viene registrata a parte e la chiave compare in elenco con un pulsante **Revoke**. Una chiave rubata è una violazione, e il proprietario viene informato tramite l'avviso di violazione. Attivala solo su una macchina attendibile sia fisicamente sia dal punto di vista amministrativo.

## Correlati

- [Operazioni agentiche](/it/docs/agentic-operations)
- [Avvisi di sicurezza](/it/docs/security-advisories)
- [Modello di sicurezza](/it/docs/security-model)
