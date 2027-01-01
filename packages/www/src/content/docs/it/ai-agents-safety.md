---
title: Sicurezza degli agenti IA e guardrail
description: Come Rediacc impedisce agli assistenti IA di programmazione di far trapelare segreti, sovrascrivere credenziali o ottenere privilegi più alti, con una sola decisione per ogni superficie, un'abilitazione esplicita più un tetto di policy e un registro di audit a catena di hash.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: it
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

Quando Claude Code, Cursor, Gemini CLI, Copilot CLI o un assistente simile pilota `rdc`, la CLI lo rileva e applica regole più severe rispetto a una persona alla tastiera. Le protezioni reggono anche quando l'agente prova a convincere la CLI a ignorarle.

## Cosa possono e non possono fare gli agenti

- **Consentito:** leggere la configurazione con i segreti oscurati (`config show`, `config field get`) ed eseguire `config field set` quando cambiano solo campi pubblici, oppure quando è accompagnato dal `--current` corretto.
- **Rifiutato, con un'alternativa per la persona:** qualsiasi `--reveal` (usa `--digest`) e `term connect <machine>` senza un repository (fai il fork di un repository e connettiti al fork).
- **Rifiutato, senza deroghe:** `config edit` in qualsiasi forma, `config field rotate`, il ripristino del backup di una configurazione e `vault disable`. Lo stesso vale per la modifica della policy, del server account, del collegamento all'archivio di configurazione, dell'indirizzo di un provider di IA, della sorgente di un modulo di provider cloud o del percorso del programma che rdc installa sulle macchine. Queste operazioni le esegue una persona da un terminale.
- **Rifiutato senza un'abilitazione esplicita:** modificare un repository grand (di produzione), modificare chi può accedere a una macchina (`config access`, `machine access`) e le operazioni sul ciclo di vita di cluster o datastore.

Ogni rifiuto viene scritto nel [registro di audit](/it/docs/ai-agents-safety-audit). Le modifiche alla configurazione dell'intero documento non hanno alcun percorso per gli agenti, perché la configurazione contiene la chiave del disco di ogni repository.

## Come vengono rilevati gli agenti

La CLI considera un processo un agente quando `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` o `COPILOT_CLI` valgono `1`, oppure `CURSOR_TRACE_ID` è impostata, nel proprio ambiente o, su Linux, nell'ambiente di un processo genitore qualsiasi, così un agente che azzera le proprie variabili viene comunque rilevato. Il rilevamento non può essere disattivato e le chiamate MCP remote contano sempre come chiamate di agenti.

## Una sola decisione: abilitazione e tetto di policy

La CLI, entrambi i server MCP, `rdc --proxy` e la console web condividono una sola decisione, quindi rifiutano e consentono le stesse cose. Un agente agisce solo dove valgono entrambe le condizioni.

1. **Il tetto di policy.** La policy dell'organizzazione, ristretta da quella del team, decide quali comandi, macchine e repository può usare chi chiama, e se le modifiche ai repository grand e le operazioni sui cluster siano consentite. Senza un record di policy, proprietari e admin possono agire e i membri no. Attraverso il servizio di comando, una modifica a un'app originale richiede poi la passkey di una persona per quel singolo passaggio. Nessuna IA collegata fa una modifica del genere, e nemmeno un'attività che gira senza una persona. Solo proprietari e admin scrivono la policy dell'organizzazione di una configurazione memorizzata, un admin di team può scrivere anche la policy di quel team, e un file di configurazione locale può avere una propria policy, che `rdc` consente di modificare solo a una persona ([Modello di sicurezza](/it/docs/security-model#policy)).
2. **L'abilitazione da parte di una persona.** All'interno del tetto, una persona indica il repository grand o il cluster che l'agente può modificare.
   - **Agenti locali:** esporta `REDIACC_ALLOW_GRAND_REPO` (nomi dei repository, oppure `*`) o `REDIACC_ALLOW_CLUSTER_OPS` (nomi dei cluster, oppure `*`) nel terminale, poi avvia l'agente. Una variabile impostata dall'agente a sessione in corso non vale.
   - **Agenti remoti:** le abilitazioni fanno parte del grant ([Server MCP remoto](/it/docs/ai-agents-mcp-remote)).

Un'abilitazione non amplia mai il tetto. Per i fork non serve alcuna abilitazione, e un repository che la CLI non riesce a identificare conta come grand.

Il controllo è più debole su Windows che su Linux e macOS. Se la CLI non riesce a verificare un'abilitazione, la rifiuta e segnala che la verifica non era disponibile; reinstallare `rdc` risolve il problema.

Una modifica distruttiva a un repository grand, come `repo delete`, chiede comunque conferma prima: un client MCP mostra una richiesta, e sulla CLI la persona riesegue il comando con `--confirm-grand <repo>`.

Ogni rifiuto riporta un codice di errore stabile come `POLICY_DENIED`, `GRAND_REPO_DENIED` o `AGENT_OPT_IN_MISSING`, così uno script può ramificare in base al codice ([Output JSON](/it/docs/ai-agents-json-output)).

## Limiti del modello comportamentale

Le protezioni sono comportamentali, non crittografiche. Un agente eseguito con lo stesso utente del file di configurazione può leggere e modificare il file direttamente, compresa la sua policy locale. Per un'applicazione crittografica usa l'[archivio di configurazione cifrato](/it/docs/config-storage), dove il server rifiuta una scrittura la cui precondizione `--current` non corrisponde.

## Cosa Rediacc non isola

Le protezioni difendono le risorse di Rediacc, non i servizi di terze parti le cui credenziali si trovano all'interno di un repository. Un fork copia il disco del genitore, file `.env` compresi. Vedi [Segreti, redazione e fork](/it/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Correlati

- [Segreti e redazione](/it/docs/ai-agents-safety-secrets)
- [Registro di audit](/it/docs/ai-agents-safety-audit)
- [Configurazione del server MCP](/it/docs/ai-agents-mcp)
- [Modello di sicurezza](/it/docs/security-model)
