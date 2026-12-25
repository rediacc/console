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
sourceHash: "25834c9293c1dd8c"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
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

`rdc repo down --checkpoint` salva lo stato in esecuzione dei container con l'etichetta `rediacc.checkpoint=true` prima dello smontaggio. Per avvio e arresto vedi [Servizi](/it/docs/services).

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
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` controlla l'integrità del filesystem. `template list` mostra i template disponibili.

## Eliminare

```bash
rdc repo delete my-app
```

L'eliminazione distrugge il repository e i suoi dati e non si può annullare. La voce di configurazione di un fork viene archiviata e si può ripristinare con `rdc repo admin archive restore`. Per un repository grand, `--archive-config` archivia anche la voce. Aggiungi `--dry-run` per l'anteprima, oppure `--purge-backups` per far eliminare i suoi backup cloud dopo il periodo di [eliminazione ritardata](/it/docs/backup-restore-retention#delayed-destruction), 7 giorni per impostazione predefinita, invece di lasciarli scadere.

## Correlati

- [Storage e dimensionamento](/it/docs/repositories-storage): ridimensionamento, trim e crescita automatica
- [Limiti di risorse](/it/docs/repositories-limits): memoria, CPU, I/O e volume in RAM
- [Segreti](/it/docs/repositories-secrets): credenziali di deploy
- [Spostare un repository](/it/docs/repositories-migrate): migrazione live e pulizia
- [Servizi](/it/docs/services)
