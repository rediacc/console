---
title: "Modello di sicurezza: agenti e policy"
description: "Cosa possono raggiungere un grant di agente e un URL MCP remoto, quanto durano e come li limitano le policy dell'organizzazione e del team."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: it
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Modello di sicurezza: agenti e policy

Un agente IA si collega a Rediacc tramite un URL MCP remoto. Questa pagina indica cosa può raggiungere quell'URL e quale policy lo limita. Il modello più ampio è in [Modello di sicurezza](/it/docs/security-model).

## Agenti e MCP remoto

![Flusso MCP remoto](/img/security-remote-mcp-flow.svg)

Un grant di agente è il detentore della chiave dietro un URL MCP remoto. Apre una configurazione, o solo le macchine e i repository nominati dal grant. Un grant che nomina macchine e nessun repository raggiunge i repository che si trovano su quelle macchine. Non porta mai la chiave dell'organizzazione. Un agente legge al massimo ciò che legge la sua persona. Il servizio di comandi ospitato può tenere le parti aperte nella sua memoria di lavoro tra una chiamata e l'altra fino al termine del grant ([dettagli](/it/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Durata.** Un URL vive 7 giorni per impostazione predefinita e al massimo 30, poi scade o viene revocato. Un client con un grant scaduto viene mandato ad autorizzare di nuovo.
- **Ambito.** Un grant raggiunge una configurazione in una regione (eu, us o asia). Un URL presentato a un'altra regione viene rifiutato, indicando la regione giusta, e non viene mai inoltrato. Le installazioni on-premise sono una regione unica.
- **Approvazione.** Un agente agisce solo dove un'abilitazione da parte di una persona e il tetto di policy lo consentono entrambi. Alcuni passaggi attendono l'approvazione di una persona, e altri passaggi possono partire senza una domanda.
- **Limiti.** Un agente non può modificare la policy, leggere i valori dei segreti né ampliare il proprio grant.
- **Raggio d'azione.** L'URL da solo non apre nulla. Una credenziale trapelata agisce come quell'utente sulla sua unica configurazione finché il grant non scade o non viene revocato. Revoca il grant dal portale dell'account.

L'output degli strumenti raggiunge il provider di modelli che l'utente collega, che Rediacc non sceglie. Vedi [Sicurezza degli agenti IA](/it/docs/ai-agents-safety).

### On-premise

Le installazioni on-premise non hanno alcun componente ospitato nel percorso. L'accesso all'host sostituisce il confine del servizio ospitato, e le chiamate agli strumenti vengono eseguite sul servizio di comando del cliente.

## Policy

![Tetto di policy](/img/security-policy-ceiling.svg)

Un agente agisce solo dove l'abilitazione da parte di una persona e l'intersezione tra la policy dell'organizzazione e quella del team lo consentono entrambe.

La policy è un record sigillato separato. Il server non può leggerla, e un record riprodotto o sostituito non supera il controllo di integrità.

- **Chi la scrive.** Solo un proprietario o admin dell'organizzazione scrive la policy dell'organizzazione. Un admin del team, un proprietario o un admin scrive la policy di quel team.
- **Come.** Una scrittura richiede 2FA, una sessione elevata e un'approvazione.
- **Chi la legge.** Ogni membro e ogni servizio di comando che lo serve.
- **Blocchi.** Un'impostazione bloccata dall'organizzazione viene ignorata nella policy di un team.
- **Nessuna policy.** Una configurazione senza un record di policy usa un valore predefinito per ruolo: proprietari e admin possono agire, i membri no. Attraverso il servizio di comando, anche un proprietario o un admin modifica un'app originale solo con una passkey per quel singolo passaggio. Viene chiesta nella console web, anche sulla scheda dell'assistente, e `rdc --proxy` stampa un link alla pagina di approvazione. Un'IA collegata non modifica alcun originale.

## Correlati

- [Modello di sicurezza](/it/docs/security-model)
- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
- [Modello di sicurezza: console e browser](/it/docs/security-model-console)
