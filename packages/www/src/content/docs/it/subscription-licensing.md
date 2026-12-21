---
title: "Abbonamento e licenze"
description: "Come si combinano piani, slot delle macchine e licenze dei repository, e come controllare e aggiornare le licenze dalla CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: it
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Abbonamento e licenze

Le licenze decidono quante macchine copre un abbonamento e se un repository può essere creato, ridimensionato o sottoposto a backup. Collaborano tre parti. Il server account firma le licenze e tiene traccia dell'utilizzo. `rdc` sulla workstation richiede le licenze e le installa sulle macchine via SSH. L'agente Rediacc su ogni macchina convalida in locale la licenza installata, senza chiamare il server account.

## Due tipi di limite

- **Le licenze flottanti** contano le macchine attive contemporaneamente. Una macchina detiene uno slot mentre crea, copia, sposta o ripristina un server, o rinnova una licenza, e per le 5 ore successive; un aggiornamento della licenza che non cambia nulla non ne detiene nessuno. Dal 17 gennaio 2027 ogni licenza copre fino a 5 macchine diverse in un mese solare (UTC); su un piano fornito senza costi il valore è 3 per slot di macchina. Vedi [Slot delle macchine e cluster](/it/docs/subscription-licensing-slots).
- **Le licenze dei repository** sono file firmati che autorizzano un repository su una macchina. Portano i limiti del piano e una scadenza. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations).

I limiti dei piani derivano da un'unica tabella nel pacchetto condiviso, e un test verifica che le celle delle licenze flottanti e dei team nella [pagina dei prezzi](/it/pricing) coincidano con quella stessa tabella. Ogni licenza flottante attiva una macchina alla volta.

| Piano | Licenze flottanti | Macchine per licenza | Dimensione del repository (GB) | Configurazioni al mese | Utenti | Repository | CPU per macchina | Prezzo mensile per licenza (USD) |
|---|---|---|---|---|---|---|---|---|
| Licenza gratuita | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Gratuito |
| Gratuito | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Gratuito |
| Professional | Da 1 a {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | Da 1 a {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Nessun limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o più | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Nessun limite | Nessun limite | Nessun limite | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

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

- [Slot delle macchine e cluster](/it/docs/subscription-licensing-slots)
- [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations)
- [Rinnovo della licenza sulle macchine](/it/docs/subscription-licensing-renewal)
- [Catena di licenze e delega](/it/docs/license-chain)
- [Installazione on-premise](/it/docs/on-premise)
