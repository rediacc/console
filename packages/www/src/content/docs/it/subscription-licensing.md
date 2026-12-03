---
title: "Abbonamento e licenze"
description: "Come si combinano piani, slot delle macchine e licenze dei repository, e come controllare e aggiornare le licenze dalla CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: it
sourceHash: "73da36c35f3309d8"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Abbonamento e licenze

Le licenze decidono quante macchine copre un abbonamento e se un repository può essere creato, ridimensionato o sottoposto a backup. Collaborano tre parti. Il server account firma le licenze e tiene traccia dell'utilizzo. `rdc` sulla workstation richiede le licenze e le installa sulle macchine via SSH. Il Renet Agent su ogni macchina convalida in locale la licenza installata, senza chiamare il server account.

## Due tipi di limite

- **Le licenze flottanti** contano le macchine. Ogni macchina detiene uno slot finché è in uso. Vedi [Slot delle macchine e cluster](/it/docs/subscription-licensing-slots).
- **Le licenze dei repository** sono file firmati che autorizzano un repository su una macchina. Portano i limiti del piano e una scadenza. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations).

Nella [pagina dei prezzi](/it/pricing) sono elencati i limiti dei piani (macchine per piano, dimensione dei repository, emissioni mensili, utenti, repository, CPU, storage di backup ospitato e prezzi). Quella pagina è l'unica fonte per quei numeri.

## Come viene concessa la licenza a un comando di repository

1. Accedi con `rdc auth login`.
2. Esegui un comando di repository come `rdc repo create` o `rdc repo up`.
3. Se la licenza richiesta manca o è scaduta, `rdc` ne richiede una nuova al server account.
4. `rdc` scrive la licenza firmata sulla macchina, che la convalida in locale prima che l'operazione prosegua.

Una prima operazione con licenza che non trova alcuna licenza avvia un passaggio di autorizzazione in un terminale interattivo: la CLI stampa un URL, prova ad aprire il browser e riprova una volta dopo l'approvazione. Gli ambienti non interattivi non attendono mai un browser. Richiedono invece un token con ambito:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Funziona anche impostare `REDIACC_TOKEN` e `REDIACC_ACCOUNT_SERVER` nell'ambiente. Limita l'ambito del token alle operazioni che servono all'automazione. Vedi [rdc vs renet](/it/docs/rdc-vs-renet) per la divisione tra workstation e server.

## Prova e ripiego su Community

Ogni nuovo account inizia una prova gratuita di 14 giorni su Professional o Business. Alla registrazione viene richiesta una carta di credito, e il primo addebito avviene solo al termine della prova, quindi disdire prima non costa nulla. È disponibile una prova per cliente.

Community (indicato come Registered, gratuito) è il livello minimo permanente e non viene offerto come scelta alla registrazione. Un account vi approda quando termina un abbonamento: una prova annullata, un piano a pagamento annullato o un pagamento fallito. Gli account creati prima del modello di prova mantengono l'accesso Community. Un repository in esecuzione continua a funzionare dopo la fine di un abbonamento. Vedi [Cosa richiede ogni operazione](/it/docs/subscription-licensing-operations) per cosa si ferma e quando.

Gli account sul canale Edge girano su Community con limiti raddoppiati e non possono acquistare piani a pagamento. Vedi [Canali di rilascio](/it/docs/release-channels).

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
