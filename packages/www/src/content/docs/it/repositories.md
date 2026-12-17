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
sourceHash: "638549f464dcc243"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Repository

Un repository è un'unità cifrata e isolata su una macchina remota, con una propria chiave che resta al cliente. Una volta montato, offre un filesystem isolato per i dati dell'applicazione, un daemon Docker dedicato separato da quello dell'host e un intervallo di rete privato con un indirizzo proprio per ogni servizio.

## Creare un repository

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` e `--size` (per esempio `5G` o `50G`) sono obbligatori. Il comando stampa i valori generati, tra cui:

- **GUID del repository**: identifica il repository sulla macchina.
- **Credenziale**: la passphrase che sblocca il repository. Resta nella configurazione locale della CLI e non viene memorizzata sulla macchina.

> **Conserva la credenziale in un luogo sicuro.** Una credenziale persa significa che i dati non si possono recuperare.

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

Ripulisci le voci sconosciute con [`rdc machine prune --prune-unknown`](/it/docs/pruning#phase-3---prune-unknown-surgical).

## Fork

Un fork è un nuovo repository indipendente con un proprio GUID e un proprio intervallo di rete. Condivide con il genitore i dati non modificati, quindi è pronto in pochi secondi qualunque sia la dimensione e occupa disco aggiuntivo solo man mano che cambia.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Un fork parte con la credenziale e i dati del genitore, comprese le credenziali memorizzate in file. Vedi [Cosa Rediacc non isola](/it/docs/ai-agents-safety#what-rediacc-does-not-isolate).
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

L'eliminazione distrugge il repository e i suoi dati e non si può annullare. La voce di configurazione di un fork viene archiviata e si può ripristinare con `rdc repo admin archive restore`. Per un repository grand, `--archive-config` archivia anche la voce. Aggiungi `--dry-run` per l'anteprima, oppure `--purge-backups` per eliminare subito i suoi backup cloud invece di lasciarli scadere.

## Correlati

- [Storage e dimensionamento](/it/docs/repositories-storage): ridimensionamento, trim e crescita automatica
- [Limiti di risorse](/it/docs/repositories-limits): memoria, CPU, I/O e volume in RAM
- [Segreti](/it/docs/repositories-secrets): credenziali di deploy
- [Spostare un repository](/it/docs/repositories-migrate): migrazione live e pulizia
- [Servizi](/it/docs/services)
