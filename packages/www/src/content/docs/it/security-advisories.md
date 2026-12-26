---
title: Avvisi di sicurezza
description: Come gli avvisi di sicurezza raggiungono un team, come si controlla l'esposizione, chi approva una correzione e come controllare cosa si riceve.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: it
sourceHash: "07c071a3bfbb96a4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Avvisi di sicurezza

Rediacc sorveglia le fonti pubbliche di vulnerabilità, cura le voci che contano e le consegna a ogni team come caso. Un caso registra se i container del team sono interessati, chi se ne occupa e quale correzione è stata scelta e approvata.

## Fonti e feed curato

- **Un record sorgente** proviene dal database OSV o dall'elenco CISA Known Exploited Vulnerabilities. Una fonte non raggiungibile viene mostrata come non recuperata da un certo momento, mai come pulita.
- **Gli avvisi curati** sono le voci pubblicate da Rediacc: componenti e versioni interessati, una sonda di esposizione, un prompt di correzione, una gravità e un flag di sfruttamento noto. Arrivano come feed firmato, e la firma di ogni voce viene verificata prima dell'uso.

Le installazioni air-gapped importano un file di feed con `rdc advisory import <file>`.

## Preferenze

La scheda **Security advisories** nelle impostazioni imposta una gravità minima, i componenti da ignorare e se ricevere i broadcast. Un broadcast va a ogni team perché l'esposizione è sconosciuta finché non viene controllata. Per impostazione predefinita raggiunge il proprietario e gli admin del team, e ogni utente può rinunciare. Anche i team con etichette dello stack ricevono gli avvisi corrispondenti ([Operazioni agentiche](/it/docs/agentic-operations#stack-labels)).

## La bacheca dei casi

`/account/advisories` elenca i casi di un team con gravità, stato, repository interessati e verdetti, chi detiene la presa in carico, la chat condivisa e le domande in sospeso.

| Azione | Effetto |
|---|---|
| **Controlla ora** | Esegue il controllo di esposizione |
| **Risolvi con l'IA** | Il clic di consenso che avvia il modello sul provider del membro stesso |
| **Prendi in carico** | Indica che il membro ci sta lavorando; gli altri vedono chi lo detiene e si uniscono alla chat |
| **Ignora**, **Rimanda** | Chiude il caso con un motivo, oppure lo nasconde per 1, 7 o 30 giorni |

## Controllo di esposizione

`rdc advisory check <advisory-id> [<repo-ref>...]` esegue la sonda dell'avviso sui container, senza alcuna chiamata a un modello, e dà a ogni container un verdetto: exposed, vulnerable ma non raggiungibile, unaffected o unknown (mai considerato sicuro). Vedi [Avvisi di sicurezza: controlli e correzioni](/it/docs/security-advisories-fixes#exposure-check).

## Strategie di correzione

Le [strategie](/it/docs/security-advisories-fixes#strategies) sono definite, ciascuna con la sua perdita di dati dichiarata. La scheda di domanda che le propone è pianificata e non è ancora collegata.

## Approvazioni

Oggi l'assistente lavora nella chat del caso come in qualsiasi altra chat: chiede prima di alcuni passaggi, e altri passaggi possono essere eseguiti senza chiedere ([Chat dell'assistente](/it/docs/ai-console#assistant-chat)). Pianificato e non ancora collegato: un admin del team risponde su strategia, ambito dell'approvazione e ogni scelta con perdita di dati, e vale la prima risposta, che viene salvata con il nome di chi ha risposto.

Quando sarà collegato, un'approvazione coprirà un singolo passaggio, ogni passaggio senza rischi per i dati della strategia scelta su un repository, la stessa strategia su ogni repository interessato, oppure un'autorizzazione permanente per i passaggi sicuri dell'avviso su repository indicati. Un'approvazione è legata al piano, quindi un piano diverso ne richiede una propria, e scade dopo 24 ore. Un passaggio che può far perdere dati non è mai pre-approvato: chiede quando viene eseguito e nessuna autorizzazione lo scavalca.

### Approvare da un avviso

1. Apri l'avviso, che porta a `/account/approve/` con la richiesta.
2. Leggi il piano, mostrato prima che venga chiesto qualsiasi cosa.
3. Approva con una passkey legata a quella richiesta. Senza passkey, si usano la sessione attiva e un controllo di step-up.

La stessa pagina approva i comandi sollevati dalla CLI, con un codice di corrispondenza. Approva solo quando coincide con il codice mostrato dove è stato eseguito il comando. Una richiesta scaduta non può essere approvata.

## Curatela (root)

`/account/admin/advisories` è la pagina di redazione dell'installazione root. Elenca i record sorgente, modifica gli avvisi curati, ne mostra l'anteprima rispetto alle fixture delle sonde e li pubblica o li ritira. **Prepara bozza con l'IA** usa crediti Rediacc. Un flag di broadcast apre un caso per ogni team.

## Correlati

- [Avvisi di sicurezza: controlli e correzioni](/it/docs/security-advisories-fixes)
- [Operazioni agentiche](/it/docs/agentic-operations)
- [Sicurezza degli agenti IA](/it/docs/ai-agents-safety)
