---
title: "Repository"
description: "Crea, monta, elenca, clona ed elimina repository cifrati su macchine remote."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: it
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repository

Un repository è un'unità cifrata e isolata su una macchina remota, con una propria chiave che è conservata nella configurazione del cliente. Una volta montato, offre un filesystem isolato per i dati dell'applicazione, un daemon Docker dedicato separato da quello dell'host e un intervallo di rete privato con un indirizzo proprio per ogni servizio.

## Creare un repository

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` e `--size` (per esempio `5G` o `50G`) sono obbligatori. Il comando genera i valori del repository, tra cui:

- **GUID del repository**: identifica il repository sulla macchina.
- **Chiave del disco**: la passphrase che apre il disco del repository e i suoi backup. È conservata nella configurazione del cliente, nel campo `credential`, e non viene memorizzata sulla macchina.

> **Conserva la chiave del disco in un luogo sicuro.** Se la chiave del disco va persa, i dati non si possono recuperare.

## Montare e smontare

Il montaggio fa parte del deploy: `rdc repo up` decifra e monta il repository, poi esegue il suo Rediaccfile. Non esiste un comando di montaggio separato.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` non è accettato in questa versione. L'app si avvia dal suo disco. Per avvio e arresto vedi [Servizi](/it/docs/services).

## Controllare lo stato ed elencare

```bash
rdc repo status my-app
rdc repo list -m server-1
```

L'elenco mostra una colonna `Type`:

| Tipo | Significato |
|---|---|
| `grand` | Un repository di primo livello |
| `fork` | Un fork di un altro repository |
| `unknown` | La CLI non riesce a classificare il repository, di solito un residuo di un'operazione interrotta |

Ripulisci le voci sconosciute con [`rdc machine prune --prune-unknown`](/it/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Un fork è un nuovo repository indipendente con un proprio GUID e un proprio intervallo di rete. Condivide con il genitore i dati non modificati, quindi è pronto in pochi secondi qualunque sia la dimensione e occupa disco aggiuntivo solo man mano che cambia.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Un fork parte con la chiave del disco e i dati del genitore, comprese le credenziali memorizzate in file. Vedi [Cosa Rediacc non isola](/it/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Segreti, concessioni GPU e concessioni di privilegi non vengono copiati. Un fork parte senza di essi. Vedi [Segreti](/it/docs/repositories-secrets).
- `--no-wait` termina quando i container sono partiti. Segui l'avanzamento con `rdc machine status <machine> --containers`.

Per congelare, nominare e unire i fork come commit Git, vedi [Branching in stile Git](/it/docs/repo-branching).

## Correggere la proprietà

Ogni file caricato da una workstation mantiene la proprietà dell'utente locale. Assegnalo all'utente universale `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` imposta un proprietario diverso. `--root-owned` passa a quel proprietario i file di proprietà di root, con `--dry-run` per l'anteprima e `--undo` per annullare. La [Guida alla migrazione](/it/docs/migration) mostra quando usarlo.

## Convalidare e applicare un template

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` controlla l'integrità del filesystem. `template list` mostra i template disponibili.

## Eliminare

```bash
rdc repo delete my-app
```

Un'app viene arrestata, e la sua macchina conserva il disco per almeno 7 giorni. Fino ad allora si può recuperare con i suoi dati, i suoi segreti e i suoi backup cloud:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Un fork viene eliminato subito, e i suoi dati non si possono recuperare. Una persona può eliminare subito anche un'app, con `--now` in un terminale. Un agente IA non può.

Aggiungi `--dry-run` per l'anteprima. Con `--now`, aggiungi `--purge-backups` per far eliminare i suoi backup cloud dopo il periodo di [eliminazione ritardata](/it/docs/backup-restore-retention#delayed-destruction), 7 giorni per impostazione predefinita, invece di lasciarli scadere.

## Correlati

- [Storage e dimensionamento](/it/docs/repositories-storage): ridimensionamento, trim e crescita automatica
- [Limiti di risorse](/it/docs/repositories-limits): memoria, CPU, I/O e volume in RAM
- [Segreti](/it/docs/repositories-secrets): credenziali di deploy
- [Spostare un repository](/it/docs/repositories-migrate): svolgimento di uno spostamento e pulizia
- [Servizi](/it/docs/services)
