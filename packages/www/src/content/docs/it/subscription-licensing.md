---
title: "Abbonamento e licenze"
description: "Come si combinano piani, macchine e licenze dei repository, e come controllare e aggiornare le licenze dalla CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: it
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# Abbonamento e licenze

Le licenze decidono quante macchine copre un abbonamento e se un repository può essere creato, ridimensionato o sottoposto a backup. Collaborano tre parti. Il server account firma le licenze e tiene traccia dell'utilizzo. `rdc` sulla workstation richiede le licenze e le installa sulle macchine via SSH. L'agente Rediacc su ogni macchina convalida in locale la licenza installata, senza chiamare il server account.

## Due tipi di limite

- **Le licenze** coprono macchine: fino a 5 nello stesso momento ciascuna. Una macchina che aggiungi è gratuita per i primi 7 giorni. Vedi [Macchine e cluster](/it/docs/subscription-licensing-slots).
- **Le licenze dei repository** sono file firmati che autorizzano un repository su una macchina. Portano i limiti del piano e una scadenza. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations).

I limiti dei piani derivano da un'unica tabella nel pacchetto condiviso, e un test verifica che le celle delle licenze flottanti e dei team nella [pagina dei prezzi](/it/pricing) coincidano con quella stessa tabella.

| Piano | Licenze flottanti | Macchine | Dimensione del repository (GB) | Configurazioni al mese | Utenti | Repository | CPU per macchina |
|---|---|---|---|---|---|---|---|
| Licenza gratuita | 1 | Qualsiasi numero | 3 | 0 | 1 | 1 | 16 |
| Gratuito | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | Da 1 a {{limit:PROFESSIONAL.floatingMax}} | 5 per licenza | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | Da 1 a {{limit:BUSINESS.floatingMax}} | 5 per licenza | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Nessun limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o più | 5 per licenza | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Nessun limite | Nessun limite | Nessun limite |

La dimensione del repository e le configurazioni al mese di Enterprise sono valori predefiniti che un preventivo Enterprise può aumentare.

## Come viene concessa la licenza a un comando di repository

1. Accedi con `rdc auth login`.
2. Esegui un comando di repository come `rdc repo create` o `rdc repo up`.
3. Se la licenza richiesta manca o è scaduta, `rdc` ne richiede una nuova al server account.
4. `rdc` scrive la licenza firmata sulla macchina, che la convalida in locale prima che l'operazione prosegua.

Una prima operazione con licenza che non trova alcuna licenza avvia un passaggio di autorizzazione in un terminale interattivo: la CLI stampa un URL, prova ad aprire il browser e riprova una volta dopo l'approvazione. Gli ambienti non interattivi non attendono mai un browser. Richiedono invece un token con ambito:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Funziona anche impostare `REDIACC_TOKEN` e `REDIACC_ACCOUNT_SERVER` nell'ambiente. Limita l'ambito del token alle operazioni che servono all'automazione. Vedi [La CLI e l'agente server](/it/docs/rdc-vs-renet) per la divisione tra workstation e server.

<a id="license-check"></a>

## Cosa invia il controllo della licenza

`rdc` chiede una licenza al server degli account quando un'app viene creata, copiata, spostata o ripristinata. La macchina la rinnova da sola, circa ogni 30 giorni, o circa ogni 4 giorni per una copia. Le app in esecuzione non hanno mai bisogno di questo contatto.

| Inviato | Scopo | Conservato |
|---|---|---|
| Un codice della macchina: un hash dell'ID hardware, dell'ID di sistema e degli indirizzi delle schede di rete | Legare la licenza alla macchina e contare le macchine | 13 mesi dopo l'ultimo utilizzo |
| Il numero di CPU | Verificare la dimensione della macchina prevista dal piano | 400 giorni |
| Gli ID dell'app e del suo originale, se è un originale o una copia, e la dimensione richiesta | Emettere la licenza giusta | Nello storico delle licenze 13 mesi dopo l'ultima licenza dell'app, oppure finché esiste lo storico se per l'app non è registrata alcuna organizzazione. Il resto 400 giorni |
| L'ID dell'app, conservato con l'organizzazione a cui appartiene | Ripristinare in qualsiasi momento i dati propri del cliente e proteggere dagli abusi | Finché esiste l'account, poi un checksum dell'ID senza l'account per 24 mesi. Con una Free License l'ID non ha data di fine: una sola licenza di questo tipo per app |
| L'ID dello storage | Legarvi la licenza | 400 giorni |
| Per le app che non sono un unico disco cifrato, come Kubernetes: tipo, dimensione, ora di modifica e diritti di accesso dello storage. Altrimenti l'ID del disco cifrato | Accorgersi di una licenza usata altrove | Non conservato |
| L'account che ha effettuato l'accesso | Sapere chi l'ha chiesta | 400 giorni |
| Se il lavoro è nuovo o un ripristino, e di quale app | Un ripristino non attende mai | Non conservato |
| Se `rdc` è in esecuzione per un agente IA | La macchina è registrata come dell'agente | Finché esiste la macchina |
| A un rinnovo, la licenza attuale o le sue date | Dimostrare il rinnovo e saltare ciò che non è ancora in scadenza | Non conservato |
| La versione di `rdc` | Rifiutare le versioni troppo vecchie | Non conservato. Con una Free License, 3 anni insieme all'accettazione |
| Solo per una Free License, l'accettazione dei Termini | Prova | 3 anni |

L'indirizzo IP non viene salvato con una licenza. Per una Free License, un suo hash calcolato con una chiave viene conservato per 72 ore.

Una richiesta di licenza non contiene i nomi di macchine e app né il contenuto dei file. Separatamente, `rdc` scrive il [registro delle attività](/it/docs/account-security-activity) della tua organizzazione: i nomi della macchina e dell'app, il comando, il suo risultato e un testo di errore, conservati per tre mesi. Con [un tuo server degli account](/it/docs/on-premise), le macchine parlano solo con quel server.

## Prova e ripiego sul piano Gratuito

Ogni nuovo account inizia una prova gratuita di 14 giorni su Professional o Business. Alla registrazione viene richiesta una carta di credito, e il primo addebito avviene solo al termine della prova, quindi disdire prima non costa nulla. È disponibile una prova per cliente.

Il piano Gratuito (un account registrato senza costi) è il livello minimo permanente e non viene offerto come scelta alla registrazione. Un account vi approda quando termina un abbonamento: una prova annullata, un piano a pagamento annullato o un pagamento fallito. Gli account creati prima del modello di prova mantengono l'accesso al piano Gratuito. Un repository in esecuzione continua a funzionare dopo la fine di un abbonamento. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations) per cosa si ferma e quando.

Gli account sul canale Edge girano sul piano Gratuito con limiti raddoppiati e non possono acquistare piani a pagamento. Vedi [Canali di rilascio](/it/docs/release-channels).

## Controllare e aggiornare le licenze

Mostra lo stato dell'abbonamento, oppure lo stato di una macchina:

```bash
rdc plan status
rdc plan status -m <machine>
```

Aggiorna la licenza di un repository su una macchina:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Il ref di `--repo` deve risolversi nella configurazione locale di `rdc`. Un repository presente sulla macchina ma assente dalla configurazione viene riportato come errore. Per i dettagli della licenza installata, compreso lo stato del rinnovo, esegui `rdc machine status <machine> --licenses`.

## Licenze di valutazione

La scheda Trials delle impostazioni dell'account (**/account/eval-licenses**) elenca le licenze di valutazione emesse all'organizzazione, di solito da un partner Rediacc che esegue una proof of concept. Ogni riga mostra l'edizione, la data di emissione, la scadenza con i giorni rimanenti e lo stato. **Download** salva il file di licenza di una valutazione attiva ed è disabilitato dopo la scadenza. La scadenza è un arresto definitivo. Gli avvisi email seguono la preferenza sulla scadenza delle valutazioni in [Avvisi del portale e notifiche email](/it/docs/portal-notifications).

## Correlati

- [Macchine e cluster](/it/docs/subscription-licensing-slots)
- [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations)
- [Rinnovo della licenza sulle macchine](/it/docs/subscription-licensing-renewal)
- [Catena di licenze e delega](/it/docs/license-chain)
- [Installazione on-premise](/it/docs/on-premise)
