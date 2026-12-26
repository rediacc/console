---
title: "MCP remoto: un agente che legge solo ciò che può leggere la sua persona"
description: "Dai a un agente IA un URL invece di un terminale, e agirà con gli stessi diritti della persona che lo ha creato: una configurazione, una regione, token di breve durata."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: it
audience: "Team che vogliono far gestire i propri server a un agente IA senza consegnargli una shell o una credenziale principale"
readerProblem: "Un agente collegato all'infrastruttura di solito eredita molti più accessi di quelli richiesti dal compito, e una credenziale dell'agente trapelata può aprire tutto."
benefit: "Un agente raggiunge una sola configurazione, con i diritti di chi lo ha creato e niente di più, e l'accesso termina da solo."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
sourceHash: "d449abea6d55334a"
sourceCommit: "68b3981089cc7d0510c6f056c3e436bd850372b5"
translatedFrom: en
---

> **In breve.** Per i team che vogliono far lavorare un agente IA sui propri server, la preoccupazione è semplice: una volta collegato, che cosa può vedere e cambiare l'agente? Con l'MCP remoto l'agente riceve un URL che raggiunge una sola configurazione, agisce con i diritti della persona che lo ha creato e usa token che durano al massimo 1 ora.
>
> - Un grant raggiunge **una configurazione** in **una regione**.
> - I token di accesso durano al massimo **1 ora**, i token di refresh al massimo **30 giorni**, e nessuno dei due sopravvive al grant.
> - L'URL di un grant vive **7 giorni** per impostazione predefinita e **30 giorni** al massimo.

## Il problema

Un agente IA che gestisce l'infrastruttura ha bisogno di una credenziale. Le scelte abituali sono scadenti: un account shell su un server, oppure un token API con un ambito molto più ampio del compito. In entrambi i casi l'agente può leggere ciò che il suo operatore non aveva alcuna intenzione di condividere, e una credenziale copiata continua a funzionare finché qualcuno non se ne accorge.

La domanda che si pone un responsabile della sicurezza non è come si collega l'agente. È che cosa può raggiungere una volta collegato, e quanto costa una fuga.

## Cosa cambia

L'agente si collega a un URL invece che a una macchina. MCP (Model Context Protocol, il modo standard con cui i client IA chiamano gli strumenti) trasporta le richieste, e le chiamate agli strumenti girano sull'executor dell'organizzazione, non su un portatile.

- **L'agente viene giudicato come la sua persona.** La policy dell'organizzazione, ristretta da quella del team, fissa il tetto. L'agente agisce solo dove lo consentono sia quel tetto sia un'abilitazione da parte di una persona. Non può modificare la policy, leggere i valori dei segreti né ampliare il proprio grant.
- **La portata è una sola configurazione.** Un utente con tre configurazioni crea tre grant. Una chiamata che nomina un'altra configurazione viene rifiutata prima che venga eseguito qualsiasi cosa.
- **La portata è una sola regione.** Un grant vive nella regione che lo ha creato. Una richiesta che arriva a un'altra regione riceve in risposta l'URL corretto e non viene inoltrata.
- **L'accesso finisce secondo i tempi previsti.** I token scadono con il grant, un grant revocato si ferma al successivo refresh dei token, e presentare due volte lo stesso token di refresh revoca il grant.

Il modo in cui il grant protegge le chiavi della configurazione è descritto nel [modello di sicurezza](/it/docs/security-model).

## Come si presenta

1. Crea un grant per una configurazione nel portale dell'account. Scegli una scadenza, se è in sola lettura o no, gli strumenti consentiti e i pattern dei nomi di macchine e repository.
2. Incolla l'URL del grant nel client MCP.
3. I client interattivi come claude.ai accedono con OAuth. Gli agenti headless usano il bearer token del grant.

Il server locale, `rdc mcp serve`, resta disponibile per un agente che gira accanto alla CLI. Lavora con gli accessi della macchina su cui gira, entro lo stesso tetto di policy.

Quando un grant scade o una chiave viene ruotata, le chiamate dell'agente falliscono con un errore chiaro e un link per autorizzare di nuovo, così un agente non più valido si ferma invece di funzionare a metà.

## Prove

Questi limiti sono applicati dal servizio e documentati nel [riferimento dell'MCP remoto](/it/docs/ai-agents-mcp-remote):

| Limite | Valore |
|---|---|
| Configurazioni per grant | 1 |
| Regioni per grant | 1 |
| Durata del token di accesso | 1 ora o il tempo residuo del grant, se inferiore |
| Durata del token di refresh | 30 giorni o il tempo residuo del grant, se inferiore |
| Durata del grant | 7 giorni per impostazione predefinita, 30 giorni al massimo |
| Frequenza | 60 chiamate al minuto, 5 in corso, per grant |

## Limiti

- **Una credenziale trapelata agisce come la sua persona.** L'URL da solo non apre nulla. Finché il grant non scade o non viene revocato, una credenziale trapelata può fare ciò che il suo creatore poteva fare su quell'unica configurazione. Non apre nessun'altra configurazione dell'organizzazione e niente al di fuori dell'executor della sua regione.
- **L'output degli strumenti arriva al provider del modello.** Tutto ciò che l'agente legge va al provider IA che l'utente collega. Rediacc non sceglie quel provider.
- **La policy salvata prima di questa release viene rifiutata.** Un proprietario o un admin la riscrive. Le scritture di configurazione fatte tramite l'executor ospitato vengono confrontate con il tetto di policy prima di essere salvate.
- **Gli agenti locali mantengono lo stesso tetto.** `rdc config edit` viene rifiutato a ogni agente locale, e nessuna variabile d'ambiente lo consente. Lo esegue una persona in un terminale. I singoli campi si possono ancora modificare con `rdc config field set`, un campo segreto solo con il suo valore attuale.

## Prossimo passo

La configurazione richiede pochi minuti e parte da [Configurazione del server MCP](/it/docs/ai-agents-mcp).
