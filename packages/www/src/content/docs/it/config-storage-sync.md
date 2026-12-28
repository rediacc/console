---
title: Registrazione e sincronizzazione dell'archivio di configurazione
description: "Collega la CLI all'archivio di configurazione, anche su un server senza browser (con un segreto di macchina), leggi offline e ripristina le versioni."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: it
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Registrazione e sincronizzazione

`rdc vault enable` collega la configurazione attiva della CLI allo store cifrato. Una volta collegata, la configurazione si sincronizza a ogni comando, le letture funzionano offline e le versioni precedenti si possono ripristinare.

## Collegare la CLI

1. Accedi con `rdc auth login`.
2. Esegui `rdc vault enable`. La CLI stampa un link e un **codice di abbinamento** come `7KQ2-M9XD-P4RT`.
3. Apri il link in un browser connesso allo stesso account e digita il codice di abbinamento mostrato nel terminale.
4. Sblocca con una chiave di sblocco.
5. La CLI salva la propria chiave del dispositivo nel keyring del sistema operativo e segnala l'esito positivo.

La richiesta scade dopo 10 minuti, e Ctrl+C la annulla. La CLI e il browser non comunicano mai direttamente, quindi funziona su un server senza browser, in WSL con il browser su Windows o con un telefono. Un link sostituito non supera il confronto del codice di abbinamento e non viene rilasciato nulla.

Quando lo store è vuoto, l'attivazione lo popola dalla configurazione locale e la riscarica per dimostrare il ciclo completo. Quando la copia sul server è ancora vuota, come dopo la prima configurazione nel portale, la CLI propone di caricarvi la configurazione locale. Quando lo store ha già contenuto, l'attivazione lo riconcilia e si interrompe in caso di vera divergenza, a meno che non si passi `--force`. `--config-id <id>` si collega a una configurazione esistente.

## Macchine headless

Un server o un runner CI senza browser si registra con un segreto di macchina.

1. Genera il segreto nella pagina **Segreti macchina** mentre lo store è sbloccato. Il segreto `RM1-` viene mostrato una sola volta con il suo id ed è limitato al team selezionato nel portale.
2. Crea un token API con l'ambito `config:enroll` per lo stesso team. Il token di un altro team non può registrare il segreto.
3. Registra:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Il segreto proviene da `REDIACC_MACHINE_SECRET`, altrimenti dallo standard input, altrimenti da una richiesta nascosta, e non è mai un argomento della riga di comando. Un segreto di macchina agisce come il membro che lo ha generato. Revocarlo ferma le nuove registrazioni e i suoi token.

## Letture e scritture offline

- **Le letture funzionano offline** da una cache cifrata, con un avviso di obsolescenza che indica la versione e l'ora in cache.
- **Le scritture richiedono il server** e falliscono in modo sicuro. Un comando riuscito significa che la modifica è sul server.
- **Le modifiche concorrenti** da due macchine vengono unite con pull, replay e push, quindi una modifica simultanea altrove non viene sovrascritta.
- **Una configurazione locale** senza blocco `remote` funziona interamente offline.

## Cache locale sigillata

Una configurazione con l'archivio remoto abilitato viene sigillata su disco per impostazione predefinita. Ogni segreto nel file di cache è memorizzato come testo cifrato con una chiave casuale conservata nel portachiavi del sistema operativo (Secret Service, Keychain, DPAPI o il portachiavi del kernel Linux). I campi pubblici, come i nomi di macchine e repository, restano leggibili, quindi elencarli non richiede alcuna chiave.

- **La sigillatura avviene alla scrittura successiva.** Una configurazione remota esistente viene sigillata al salvataggio successivo, compreso un aggiornamento della cache, e la sua copia `.bak` viene sovrascritta con i byte sigillati. Una configurazione locale non viene sigillata in questo modo.
- **Password principale facoltativa.** `rdc config master-password set` aggiunge una password sopra la chiave del portachiavi, e `change` e `remove` la gestiscono. La password viene letta da un prompt o da `--password-file`, mai da un'opzione con valore.
- **Disattivare la sigillatura.** `rdc config seal off` lascia una configurazione non sigillata, `rdc config seal on` la sigilla di nuovo e `rdc config seal status` mostra lo stato.
- **Se la chiave del portachiavi va persa**, per esempio dopo un riavvio che svuota il portachiavi del kernel Linux, la CLI recupera di nuovo la configurazione dall'archivio, la sigilla con una nuova chiave e stampa un avviso. Offline l'elenco continua a funzionare e la lettura di un segreto chiede `rdc vault refresh`. Il token API memorizzato non è leggibile dopo una perdita di chiave, quindi eseguire `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` disattiva la sigillatura.** La chiave resterebbe in chiaro accanto alla configurazione, quindi le scritture proseguono senza sigillatura con un avviso e `rdc config seal on` fallisce.
- **Disabilitare l'archivio** con `rdc vault disable` o `--local` rimuove la sigillatura della configurazione ed elimina la voce del portachiavi.

## Cosa si sincronizza

Tutto ciò che sta in una configurazione si sincronizza, tranne questi campi locali del dispositivo: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` e `account.e2ePublicKey`.

## Versioni e ripristino

Il server conserva le ultime 50 versioni di ogni configurazione.

```bash
rdc vault versions
rdc vault restore <version>
```

Un ripristino pubblica il vecchio contenuto come nuova versione sopra quella attuale, e ogni dispositivo la riceve al pull successivo. `rdc vault status` mostra la connessione e `rdc vault disable` la scollega.

## Correlati

- [Archivio di configurazione](/it/docs/config-storage)
- [Chiavi e ripristino](/it/docs/config-storage-keys)
- [Struttura della configurazione](/it/docs/architecture-config)
