---
title: Avvisi di sicurezza
description: Come gli avvisi di sicurezza di Rediacc raggiungono un team, come si verifica l'esposizione, come si scelgono e approvano le correzioni e come controllare ciò che si riceve.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: it
sourceHash: "8117b50e44767293"
sourceCommit: "aa931698b82ad88411d3961713e3e40129811a40"
---

# Avvisi di sicurezza

Rediacc monitora le fonti pubbliche di vulnerabilità, cura le voci che contano e le consegna a ogni team come caso. Un caso registra se i container del team sono interessati, chi se ne occupa e quale correzione è stata scelta e approvata.

## Fonti e feed curato

Due livelli alimentano il portale:

- **Record di origine.** Il database OSV e l'elenco CISA delle vulnerabilità note sfruttate, scaricati da ogni installazione. Una fonte non raggiungibile viene mostrata come non recuperata da un certo momento, mai come pulita.
- **Avvisi curati.** Le voci pubblicate da Rediacc: componenti interessati e intervalli di versioni, una sonda di esposizione, il prompt principale di correzione, una gravità, il flag di sfruttamento noto e un flag di diffusione. Vengono scaricati come feed firmato, e la firma di ogni voce viene verificata prima dell'uso. Un'installazione che non raggiunge il feed mostra comunque i record di origine con il prompt di correzione di base.

Un'installazione isolata dalla rete importa un file di feed dalla CLI con `rdc advisory import <file>`.

## Preferenze

La scheda **Avvisi di sicurezza** nelle impostazioni controlla ciò che riceve un utente:

- Una gravità minima.
- I componenti da ignorare.
- Se ricevere le diffusioni.

Una diffusione è un avviso che Rediacc invia a ogni team perché l'impatto è noto solo dopo la verifica. I destinatari predefiniti sono il proprietario e gli amministratori del team, e ogni utente può disattivarle. I team con etichette di stack ricevono anche gli avvisi che corrispondono alle loro etichette. Vedi [Operazioni agentiche](/it/docs/agentic-operations#stack-labels).

Gli avvisi del browser consegnano la notifica. Il browser mostra una notifica di sistema anche con la scheda chiusa, per esempio «Serve l'approvazione», e nell'avviso non c'è nulla dei dati del repository. Vedi [App mobile](/it/docs/mobile-app).

## La bacheca dei casi

**/account/advisories** elenca i casi di un team con gravità, flag di sfruttamento noto, stato, repository interessati con i loro verdetti, chi detiene la presa in carico, la chat condivisa, domande e approvazioni in sospeso.

Lo stato di un caso è nuovo, in verifica, non interessato, interessato, in corso, in attesa di approvazione, corretto, saltato, posticipato o fallito.

Azioni:

- **Verifica ora** esegue il controllo di esposizione.
- **Correggi con l'IA** è il clic di consenso che avvia il modello sul provider del membro.
- **Prendi in carico** segna il membro che ci lavora. La presa in carico dura 2 ore e si rinnova a ogni turno. Un secondo membro vede chi la detiene e si unisce alla chat condivisa.
- **Salta con motivo** e **Posticipa** di 1, 7 o 30 giorni.

## Controllo di esposizione

`rdc advisory check <advisory-id> [<repo-ref>...]` esegue la sonda dell'avviso sui container, senza chiamare alcun modello. Una sonda legge la versione di un binario, la versione di un pacchetto, un valore d'ambiente dell'immagine, una corrispondenza di configurazione o l'esposizione di un container tramite le sue label e le porte pubblicate. Una sonda non contiene comandi liberi, solo binari e argomenti in elenco consentito, e la sua firma viene verificata prima dell'esecuzione.

Ogni container riceve un verdetto:

- **Esposto**: interessato e raggiungibile.
- **Vulnerabile, non raggiungibile**: interessato ma non raggiungibile.
- **Non interessato.**
- **Sconosciuto**: mostrato come sconosciuto, mai come sicuro.

## Strategie di correzione

L'agente propone le strategie adatte, con quella consigliata per prima, in un'unica scheda domanda con un campo per una risposta propria. La perdita di dati è indicata per ciascuna.

| Strategia | Cosa succede | Perdita di dati |
|---|---|---|
| Provare su un fork, poi applicare sul posto | La correzione gira prima su un fork, poi sul repository dopo uno snapshot. Consigliata. | Nessuna in caso di successo. Un rollback allo snapshot perde le scritture successive. |
| Sul posto con snapshot | Snapshot, applicazione, verifica. Per aggiornamenti a livello di patch. | Un rollback perde le scritture successive. |
| Correggere su un fork, poi promuovere | Il fork viene promosso e i vecchi dati restano come fork di backup. | Si perdono le scritture tra il fork e la promozione. La scheda indica il divario in minuti. |
| Promuovere con blocco delle scritture | Le scritture vengono bloccate, un ultimo fork viene corretto e promosso, poi le scritture riprendono. | Nessuna. Il downtime equivale al blocco. |
| Promuovere con recupero | Le modifiche dal fork vengono unite prima della promozione. | Possibile, perché l'unione lavora sui file. Disattivata per i repository con volumi di database. |
| Blue-green con cambio di route | Il traffico passa al fork corretto e può tornare indietro subito. | Le scritture che il fork non ha visto. |
| Canary | Una quota ponderata del traffico va prima all'immagine corretta. Solo repository di cluster. | Nessuna. |
| Prima il backup | Backup, applicazione sul posto, ripristino in caso di errore. | Un ripristino perde le scritture successive. |
| Mitigare senza aggiornare | Una modifica di configurazione rimuove il fattore scatenante. | La disponibilità, non i dati. |
| Saltare, posticipare o accettare il rischio | Lo stato del caso cambia con un motivo. | Nessuna. |

Prima dell'avvio di un fork di prova, l'agente chiede dell'egress di rete: solo registry, registry più host elencati, internet aperto o nessuno. Chiede anche se montare i dati del fork in sola lettura. Si consiglia la scelta più restrittiva.

L'agente mostra il prompt principale in sola lettura nella chat come «Prompt di Rediacc, revisione N».

## Approvazioni

Strategia, ambito dell'approvazione, ogni scelta con perdita di dati e ogni salto ricevono risposta da un amministratore del team. Gli altri membri vedono «In attesa di un amministratore del team», e ogni amministratore del team riceve un avviso e un'allerta. Vale la prima risposta, salvata con il nome di chi ha risposto. Una terza persona vede «Risposta di» e non può rispondere di nuovo.

Cosa copre un'approvazione è una seconda domanda: questo passaggio, tutti i passaggi della strategia scelta su questo repository che non possono perdere dati, la stessa strategia su ogni repository interessato del team, oppure un'autorizzazione permanente per i passaggi sicuri dell'avviso su repository indicati. Un'approvazione è legata a un hash del piano, quindi un piano diverso richiede la propria approvazione, e scade dopo 24 ore.

Un passaggio che può perdere dati non è mai coperto in anticipo. Ognuno pone la propria domanda quando viene eseguito, indica il divario, e nessuna autorizzazione, concessione o finestra senza supervisione lo elimina.

### Approvare da un'allerta

Un'allerta apre **/account/approve/** con la richiesta. La pagina mostra il piano prima di chiedere qualsiasi cosa. Un amministratore del team approva con una passkey la cui challenge è legata a quella richiesta e a quel piano. Senza passkey, la pagina ricade sulla sessione autenticata e su un controllo di verifica aggiuntiva.

La stessa pagina approva anche un comando generato dalla CLI, da una chat IA o da una concessione MCP. Mostra il grand repo, la macchina, il repo, chi l'ha richiesto, il dispositivo, da quanto tempo è stato generato e un codice di corrispondenza. Approva solo se il codice coincide con quello mostrato dove è stato eseguito il comando. Una richiesta è In attesa, Approvata, Rifiutata, Scaduta oppure Approvata e già usata, e una scaduta non si può più approvare.

## Cura (root)

**/account/admin/advisories** è la pagina root dell'installazione di redazione. Elenca i record di origine, crea e modifica gli avvisi curati, li mostra in anteprima su fixture di sonda e li pubblica o ritira. Ogni pubblicazione aumenta la revisione, e una conversazione registra la revisione da cui è partita.

**Bozza con l'IA** usa il provider Rediacc e i crediti Rediacc. Impostare il flag di diffusione di un avviso apre un caso per ogni team.
